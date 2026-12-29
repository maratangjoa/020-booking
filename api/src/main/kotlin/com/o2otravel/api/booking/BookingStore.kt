package com.o2otravel.api.booking

import com.o2otravel.api.ConflictException
import com.o2otravel.api.NotFoundException
import com.o2otravel.api.crypto.PiiCipher
import com.o2otravel.api.crypto.maskCardNumber
import com.o2otravel.api.crypto.maskName
import com.o2otravel.api.crypto.maskPhone
import com.o2otravel.api.db.Actor
import com.o2otravel.api.db.ActorTransactions
import com.o2otravel.api.member.maskEmail
import java.security.SecureRandom
import java.sql.ResultSet
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository

/** Same key, different request (docs/11 A2-6). */
class IdempotencyConflictException : RuntimeException("idempotency key reused with a different request")

enum class Unavailable { SOLD_OUT, OCCUPANCY, MIN_STAY, NOT_SELLABLE }

/** What the customer sees right after asking for a room: the amount to pay and how long the room is kept. */
data class BookingView(
    val bookingId: UUID,
    val bookingNo: String,
    val status: String,
    val orderId: String?,
    val orderName: String?,
    val amount: Long?,
    val holdExpiresAt: Instant?,
    val failureReason: String?,
    /** Seconds left on the hold by the DB's clock (0 once expired). */
    val holdSecondsLeft: Long = 0,
)

sealed interface HoldResult {
    data class Held(val view: BookingView) : HoldResult
    data class Refused(val reason: Unavailable) : HoldResult
}

/** The PG's approval, as the saga records it. */
data class Approval(
    val paymentKey: String,
    val method: String?,
    val approvedAmount: Long,
    val approvedAt: String?,
    val cardIssuer: String?,
    val cardNumberMasked: String?,
    val transactionKey: String?,
)

data class PaymentTarget(val bookingId: UUID, val status: String, val orderId: String, val amount: Long)

data class BookingDetail(
    val bookingNo: String,
    val status: String,
    val stayId: UUID,
    val stayName: String?,
    val roomName: String?,
    val planName: String?,
    val checkIn: LocalDate,
    val checkOut: LocalDate,
    val rooms: Int,
    val adults: Int,
    val children: Int,
    val amount: Long?,
    val orderId: String?,
    val orderName: String?,
    val paymentStatus: String?,
    val paymentMethod: String?,
    val holdExpiresAt: Instant?,
    val bookerNameMasked: String?,
    val createdAt: Instant,
)

/**
 * Booking rows in two halves (docs/11 A2-3): the customer role writes only the PENDING request (no prices, V8),
 * and every price, inventory and payment change runs as o2o_worker. Each worker step is guarded by the booking's
 * current status under a row lock, so running a step twice changes nothing the second time.
 */
@Repository
class BookingStore(private val actors: ActorTransactions, private val jdbc: JdbcClient, private val cipher: PiiCipher) {
    private val random = SecureRandom()

    /** Records the request, booker PII (encrypted) and the partner consent; returns the existing booking for a replay. */
    fun createPending(actor: Actor, request: NewBooking, key: String, consentVersion: String, clientIp: String): UUID = actors.run(actor) {
        val scope = "customer:${actor.userId}:POST /api/bookings"
        // HMAC, not plain SHA-256: the hash covers the booker's name, email and phone (review C2).
        val fingerprint = cipher.fingerprint(request.canonical())
        val inserted = jdbc.sql(
            """insert into app.idempotency_record (scope, idempotency_key, request_sha256, expires_at)
               values (:scope, :key, :sha, now() + interval '1 day') on conflict do nothing""",
        ).param("scope", scope).param("key", key).param("sha", fingerprint).update() == 1
        if (!inserted) return@run replay(scope, key, fingerprint)
        limitActiveHolds(actor)

        val tenant = jdbc.sql("select tenant_id from app.property where id = :id").param("id", request.stayId)
            .query(UUID::class.java).optional().orElseThrow { NotFoundException("숙소를 찾을 수 없어요.") }
        val bookingId = jdbc.sql(
            "insert into app.booking (booking_no, customer_user_id, idempotency_key) values (:no, :u, :key) returning id",
        ).param("no", bookingNo()).param("u", actor.userId).param("key", key).query(UUID::class.java).single()
        val stayRowId = insertStay(bookingId, tenant, request)
        insertPii(bookingId, stayRowId, tenant, request.booker)
        jdbc.sql(
            """insert into app.consent_record (user_id, consent_type, document_version, agreed, client_ip, channel)
               values (:u, 'THIRD_PARTY_PARTNER', :v, true, cast(:ip as inet), 'WEB')""",
        ).param("u", actor.userId).param("v", consentVersion).param("ip", clientIp).update()
        jdbc.sql("update app.idempotency_record set resource_id = :id where scope = :scope and idempotency_key = :key")
            .param("id", bookingId).param("scope", scope).param("key", key).update()
        bookingId
    }

    /** Prices from daily_rate and holds every night, or refuses without touching inventory. Repeatable. */
    fun hold(bookingId: UUID, holdFor: Duration): HoldResult = actors.runAsWorker {
        val b = lockBooking(bookingId)
        if (b.status != "PENDING") {
            return@runAsWorker view(bookingId)?.let { HoldResult.Held(it) } ?: HoldResult.Refused(refusalOf(bookingId))
        }
        val refusal = checkSellable(b)
        if (refusal != null) {
            fail(b, refusal.name)
            return@runAsWorker HoldResult.Refused(refusal)
        }
        val perRoom = rates(b).sumOf { it }
        val amount = Math.multiplyExact(perRoom, b.rooms.toLong())
        moveInventory(b, heldDelta = b.rooms, soldDelta = 0, movement = "HOLD")
        val commission = jdbc.sql("select commission_rate_bp from app.tenant where id = :t").param("t", b.tenant).query(Int::class.java).single()
        jdbc.sql(
            """insert into app.inventory_hold (tenant_id, room_type_id, check_in, check_out, quantity, booking_stay_id, expires_at)
               values (:t, :rt, :in, :out, :q, :sid, now() + make_interval(secs => :secs))""",
        ).param("t", b.tenant).param("rt", b.roomType).param("in", b.checkIn).param("out", b.checkOut).param("q", b.rooms)
            .param("sid", b.stayRowId).param("secs", holdFor.seconds).update()
        jdbc.sql("update app.booking_stay set status = 'HELD', amount = :a, commission_rate_bp = :bp where id = :sid")
            .param("a", amount).param("bp", commission).param("sid", b.stayRowId).update()
        jdbc.sql(
            """update app.booking set status = 'HELD', total_amount = :a, workflow_id = :wf,
                      hold_expires_at = now() + make_interval(secs => :secs) where id = :id""",
        ).param("a", amount).param("wf", workflowId(bookingId)).param("secs", holdFor.seconds).param("id", bookingId).update()
        jdbc.sql("insert into app.payment (booking_id, pg_order_id, requested_amount) values (:id, :o, :a)")
            .param("id", bookingId).param("o", "O2O-${b.bookingNo}").param("a", amount).update()
        history(bookingId, "PENDING", "HELD", "PRICED_AND_HELD")
        HoldResult.Held(checkNotNull(view(bookingId)))
    }

    /** Payment approved: held → sold, payment and booking confirmed, ledger entry. No-op once CONFIRMED. */
    fun finalize(bookingId: UUID, approval: Approval): Unit = actors.runAsWorker {
        val b = lockBooking(bookingId)
        if (b.status == "CONFIRMED") return@runAsWorker
        check(b.status == "HELD") { "booking $bookingId is ${b.status}, cannot confirm" }
        val payment = jdbc.sql(
            """update app.payment set status = 'APPROVED', payment_key = :k, method = :m, approved_amount = :a,
                      approved_at = cast(:at as timestamptz), card_issuer = :ci, card_number_masked = :cn
               where booking_id = :id and status = 'READY' returning id, pg_order_id, requested_amount""",
        ).param("k", approval.paymentKey).param("m", approval.method).param("a", approval.approvedAmount)
            .param("at", approval.approvedAt).param("ci", approval.cardIssuer).param("cn", approval.cardNumberMasked?.let(::maskCardNumber)).param("id", bookingId)
            .query { rs, _ -> Triple(rs.getObject("id", UUID::class.java), rs.getString("pg_order_id"), rs.getLong("requested_amount")) }
            .single()
        check(payment.third == approval.approvedAmount) { "approved amount differs from the requested amount" }
        jdbc.sql(
            """insert into app.payment_transaction (payment_id, tx_type, amount, pg_transaction_key, idempotency_key, status)
               values (:p, 'APPROVE', :a, :tk, :ik, 'SUCCEEDED') on conflict (idempotency_key) do nothing""",
        ).param("p", payment.first).param("a", approval.approvedAmount).param("tk", approval.transactionKey)
            .param("ik", confirmKey(payment.second)).update()
        moveInventory(b, heldDelta = -b.rooms, soldDelta = b.rooms, movement = "CONFIRM")
        jdbc.sql("update app.inventory_hold set status = 'CONFIRMED' where booking_stay_id = :sid and status = 'HELD'")
            .param("sid", b.stayRowId).update()
        jdbc.sql("update app.booking_stay set status = 'CONFIRMED' where id = :sid").param("sid", b.stayRowId).update()
        jdbc.sql("update app.booking set status = 'CONFIRMED' where id = :id").param("id", bookingId).update()
        history(bookingId, "HELD", "CONFIRMED", "PAYMENT_APPROVED")
        journal(payment.first, b.bookingNo, approval.approvedAmount)
    }

    /** Compensation (docs/11 A2-10): gives the rooms back and closes the booking. No-op unless still HELD. */
    fun release(bookingId: UUID, outcome: ReleaseOutcome, failureCode: String?): Unit = actors.runAsWorker {
        val b = lockBooking(bookingId)
        if (b.status != "HELD") return@runAsWorker
        moveInventory(b, heldDelta = -b.rooms, soldDelta = 0, movement = "RELEASE")
        val expired = outcome == ReleaseOutcome.EXPIRED
        jdbc.sql("update app.inventory_hold set status = :s where booking_stay_id = :sid and status = 'HELD'")
            .param("s", if (expired) "EXPIRED" else "RELEASED").param("sid", b.stayRowId).update()
        val paymentId = jdbc.sql("update app.payment set status = :s where booking_id = :id and status = 'READY' returning id, pg_order_id, requested_amount")
            .param("s", if (expired) "EXPIRED" else "FAILED").param("id", bookingId)
            .query { rs, _ -> Triple(rs.getObject("id", UUID::class.java), rs.getString("pg_order_id"), rs.getLong("requested_amount")) }
            .optional().orElse(null)
        if (paymentId != null && failureCode != null) {
            jdbc.sql(
                """insert into app.payment_transaction (payment_id, tx_type, amount, idempotency_key, status, failure_code)
                   values (:p, 'APPROVE', :a, :ik, 'FAILED', :c) on conflict (idempotency_key) do nothing""",
            ).param("p", paymentId.first).param("a", paymentId.third).param("ik", confirmKey(paymentId.second))
                .param("c", failureCode.take(MAX_CODE)).update()
        }
        fail(b, outcome.name)
    }

    fun paymentTarget(actor: Actor, bookingNo: String): PaymentTarget? = actors.run(actor) {
        jdbc.sql(
            """select b.id, b.status, p.pg_order_id, p.requested_amount
               from app.booking b join app.payment p on p.booking_id = b.id where b.booking_no = :no""",
        ).param("no", bookingNo).query { rs, _ ->
            PaymentTarget(rs.getObject("id", UUID::class.java), rs.getString("status"), rs.getString("pg_order_id"), rs.getLong("requested_amount"))
        }.optional().orElse(null)
    }

    /** Why a booking ended (a ReleaseOutcome name); customers cannot read the history table, so the worker reads it. */
    fun lastReason(bookingId: UUID): String? = actors.runAsWorker {
        jdbc.sql("select reason from app.booking_status_history where booking_id = :id order by id desc limit 1")
            .param("id", bookingId).query(String::class.java).optional().orElse(null)
    }

    /** HELD bookings whose hold ran out more than [grace] ago: normally the saga has released them already. */
    fun staleHolds(grace: Duration, limit: Int): List<UUID> = actors.runAsWorker {
        jdbc.sql(
            """select id from app.booking where status = 'HELD' and hold_expires_at < now() - make_interval(secs => :g)
               order by hold_expires_at limit :n""",
        ).param("g", grace.seconds).param("n", limit).query(UUID::class.java).list().filterNotNull()
    }

    /** The amount the saga may approve, read as the worker so an activity never trusts its own input alone. */
    fun expectedPayment(bookingId: UUID): PaymentTarget = actors.runAsWorker {
        jdbc.sql(
            """select b.id, b.status, p.pg_order_id, p.requested_amount from app.booking b
               join app.payment p on p.booking_id = b.id where b.id = :id""",
        ).param("id", bookingId).query { rs, _ ->
            PaymentTarget(rs.getObject("id", UUID::class.java), rs.getString("status"), rs.getString("pg_order_id"), rs.getLong("requested_amount"))
        }.single()
    }

    fun bookingIdOf(actor: Actor, key: String): UUID? = actors.run(actor) {
        jdbc.sql("select id from app.booking where idempotency_key = :key and customer_user_id = :u")
            .param("key", key).param("u", actor.userId).query(UUID::class.java).optional().orElse(null)
    }

    /** The customer's own booking (RLS: another customer's number finds nothing). */
    fun detail(actor: Actor, bookingNo: String): BookingDetail? = actors.run(actor) {
        jdbc.sql(DETAIL_SQL).param("no", bookingNo).query { rs, _ -> rs.toDetail() }.optional().orElse(null)
    }

    // --- internals (all inside an open transaction) ---

    private data class Locked(
        val id: UUID,
        val status: String,
        val bookingNo: String,
        val stayRowId: UUID,
        val tenant: UUID,
        val property: UUID,
        val roomType: UUID,
        val ratePlan: UUID,
        val checkIn: LocalDate,
        val checkOut: LocalDate,
        val rooms: Int,
        val guests: Int,
    ) {
        val nights: Int get() = ChronoUnit.DAYS.between(checkIn, checkOut).toInt()
        val perRoom: Int get() = (guests + rooms - 1) / rooms
    }

    private fun lockBooking(bookingId: UUID): Locked = jdbc.sql(
        """select b.id, b.status, b.booking_no, s.id as stay_row, s.tenant_id, s.property_id, s.room_type_id, s.rate_plan_id,
                  s.check_in, s.check_out, s.quantity, s.adults + s.children as guests
           from app.booking b join app.booking_stay s on s.booking_id = b.id where b.id = :id for update of b, s""",
    ).param("id", bookingId).query { rs, _ ->
        Locked(
            rs.getObject("id", UUID::class.java), rs.getString("status"), rs.getString("booking_no"), rs.getObject("stay_row", UUID::class.java),
            rs.getObject("tenant_id", UUID::class.java), rs.getObject("property_id", UUID::class.java),
            rs.getObject("room_type_id", UUID::class.java), rs.getObject("rate_plan_id", UUID::class.java),
            rs.getObject("check_in", LocalDate::class.java), rs.getObject("check_out", LocalDate::class.java),
            rs.getInt("quantity"), rs.getInt("guests"),
        )
    }.single()

    /** Locks the nights in date order (same order for everyone, so two bookings cannot deadlock), then checks them. */
    private fun checkSellable(b: Locked): Unavailable? {
        val room = jdbc.sql(
            """select rt.max_occupancy from app.property p
               join app.room_type rt on rt.id = :rt and rt.property_id = p.id and rt.active
               join app.rate_plan rp on rp.id = :rp and rp.property_id = p.id and rp.active
               where p.id = :p and p.status = 'LISTED'""",
        ).param("p", b.property).param("rt", b.roomType).param("rp", b.ratePlan).query(Int::class.java).optional().orElse(null)
            ?: return Unavailable.NOT_SELLABLE
        if (room < b.perRoom) return Unavailable.OCCUPANCY
        val nights = jdbc.sql(
            """select stay_date, total_rooms - sold - held - out_of_order as free, stop_sell from app.room_inventory
               where room_type_id = :rt and stay_date >= :in and stay_date < :out order by stay_date for update""",
        ).param("rt", b.roomType).param("in", b.checkIn).param("out", b.checkOut)
            .query { rs, _ -> rs.getInt("free") >= b.rooms && !rs.getBoolean("stop_sell") }.list()
        val rateRows = jdbc.sql(
            """select stay_date = :in as first_night, min_stay, closed or currency <> 'KRW' as blocked from app.daily_rate
               where room_type_id = :rt and rate_plan_id = :rp and stay_date >= :in and stay_date < :out""",
        ).param("rt", b.roomType).param("rp", b.ratePlan).param("in", b.checkIn).param("out", b.checkOut)
            .query { rs, _ -> Triple(rs.getBoolean("first_night"), rs.getInt("min_stay"), rs.getBoolean("blocked")) }.list()
        val minStay = rateRows.firstOrNull { it.first }?.second
        return when {
            minStay != null && minStay > b.nights -> Unavailable.MIN_STAY
            nights.size != b.nights || nights.any { !it } -> Unavailable.SOLD_OUT
            rateRows.size != b.nights || rateRows.any { it.third } -> Unavailable.SOLD_OUT
            else -> null
        }
    }

    private fun rates(b: Locked): List<Long> = jdbc.sql(
        "select price from app.daily_rate where room_type_id = :rt and rate_plan_id = :rp and stay_date >= :in and stay_date < :out",
    ).param("rt", b.roomType).param("rp", b.ratePlan).param("in", b.checkIn).param("out", b.checkOut).query { rs, _ -> rs.getLong(1) }.list()

    /** One UPDATE per booking and one ledger row per night; the CHECK on room_inventory is the last line against overbooking. */
    private fun moveInventory(b: Locked, heldDelta: Int, soldDelta: Int, movement: String) {
        val changed = jdbc.sql(
            """update app.room_inventory set held = held + :h, sold = sold + :s
               where room_type_id = :rt and stay_date >= :in and stay_date < :out""",
        ).param("h", heldDelta).param("s", soldDelta).param("rt", b.roomType).param("in", b.checkIn).param("out", b.checkOut).update()
        check(changed == b.nights) { "inventory rows for ${b.bookingNo}: $changed of ${b.nights}" }
        jdbc.sql(
            """insert into app.inventory_movement (tenant_id, room_type_id, stay_date, channel_id, movement_type, delta_sold, delta_held, ref_type, ref_id)
               select :t, :rt, d::date, 1, :m, :s, :h, 'BOOKING_STAY', :sid
               from generate_series(cast(:in as date), cast(:out as date) - 1, interval '1 day') d""",
        ).param("t", b.tenant).param("rt", b.roomType).param("m", movement).param("s", soldDelta).param("h", heldDelta)
            .param("sid", b.stayRowId).param("in", b.checkIn).param("out", b.checkOut).update()
    }

    private fun fail(b: Locked, reason: String) {
        jdbc.sql("update app.booking_stay set status = 'CANCELLED', cancelled_at = now() where id = :sid").param("sid", b.stayRowId).update()
        jdbc.sql("update app.booking set status = 'FAILED' where id = :id").param("id", b.id).update()
        history(b.id, b.status, "FAILED", reason)
    }

    private fun history(bookingId: UUID, from: String, to: String, reason: String) {
        jdbc.sql(
            """insert into app.booking_status_history (booking_id, from_status, to_status, actor_type, reason)
               values (:id, :f, :t, 'SYSTEM', :r)""",
        ).param("id", bookingId).param("f", from).param("t", to).param("r", reason).update()
    }

    /** Money received for a stay not yet used is a liability (선수금), not revenue (docs/11 A2-14). */
    private fun journal(paymentId: UUID, bookingNo: String, amount: Long) {
        val exists = jdbc.sql("select count(*) from app.journal_entry where source_type = 'PAYMENT' and source_id = :p")
            .param("p", paymentId).query(Int::class.java).single() > 0
        if (exists) return
        val entry = jdbc.sql(
            "insert into app.journal_entry (source_type, source_id, description) values ('PAYMENT', :p, :d) returning id",
        ).param("p", paymentId).param("d", "예약 $bookingNo 결제 승인").query(UUID::class.java).single()
        jdbc.sql(
            """insert into app.journal_line (entry_id, account_code, debit, credit) values
               (:e, '$PG_RECEIVABLE', :a, 0), (:e, '$CUSTOMER_ADVANCE', 0, :a)""",
        ).param("e", entry).param("a", amount).update()
    }

    /**
     * One account may hold at most [MAX_ACTIVE_HOLDS] unpaid bookings, so a script cannot sell a property out by
     * renewing holds every 10 minutes (security review H3). The advisory lock queues this user's concurrent requests.
     */
    private fun limitActiveHolds(actor: Actor) {
        jdbc.sql("select pg_advisory_xact_lock(hashtextextended(cast(:u as text), 0))").param("u", actor.userId).query { _, _ -> }.list()
        val active = jdbc.sql(
            """select count(*) from app.booking where customer_user_id = :u
                 and (status = 'PENDING' or (status = 'HELD' and hold_expires_at > now()))""",
        ).param("u", actor.userId).query(Long::class.java).single()
        if (active >= MAX_ACTIVE_HOLDS) throw ConflictException("TOO_MANY_HOLDS", "결제를 기다리는 예약이 이미 있어요. 그 예약을 결제하거나 10분 뒤에 다시 시도해 주세요.")
    }

    private fun replay(scope: String, key: String, fingerprint: ByteArray): UUID {
        val row = jdbc.sql("select request_sha256, resource_id from app.idempotency_record where scope = :scope and idempotency_key = :key")
            .param("scope", scope).param("key", key)
            .query { rs, _ -> rs.getBytes("request_sha256") to rs.getObject("resource_id", UUID::class.java) }.single()
        if (!row.first.contentEquals(fingerprint)) throw IdempotencyConflictException()
        // The first request wrote resource_id in its own transaction, which committed before our insert returned.
        return checkNotNull(row.second) { "idempotency record without a booking" }
    }

    private fun insertStay(bookingId: UUID, tenant: UUID, r: NewBooking): UUID = jdbc.sql(
        """insert into app.booking_stay (booking_id, tenant_id, property_id, room_type_id, rate_plan_id, channel_id,
                                         check_in, check_out, quantity, adults, children)
           values (:b, :t, :p, :rt, :rp, 1, :in, :out, :q, :a, :c) returning id""",
    ).param("b", bookingId).param("t", tenant).param("p", r.stayId).param("rt", r.roomTypeId).param("rp", r.ratePlanId)
        .param("in", r.stay.checkIn).param("out", r.stay.checkOut).param("q", r.stay.rooms).param("a", r.stay.adults)
        .param("c", r.stay.children).query(UUID::class.java).single()

    /** The booker is also the guest the partner sees (제3자 제공, consented above). */
    private fun insertPii(bookingId: UUID, stayRowId: UUID, tenant: UUID, booker: Booker) {
        jdbc.sql(
            """insert into app.booking_contact (booking_id, name_enc, name_masked, email_enc, email_masked, phone_enc, phone_masked)
               values (:b, :n, :nm, :e, :em, :p, :pm)""",
        ).param("b", bookingId)
            .param("n", cipher.encrypt(booker.name, "booking_contact.name:$bookingId")).param("nm", maskName(booker.name))
            .param("e", cipher.encrypt(booker.email, "booking_contact.email:$bookingId")).param("em", maskEmail(booker.email))
            .param("p", cipher.encrypt(booker.phoneDigits, "booking_contact.phone:$bookingId")).param("pm", maskPhone(booker.phoneDigits))
            .update()
        jdbc.sql(
            """insert into app.booking_stay_guest (booking_stay_id, tenant_id, name_enc, name_masked, phone_enc, phone_masked)
               values (:s, :t, :n, :nm, :p, :pm)""",
        ).param("s", stayRowId).param("t", tenant)
            .param("n", cipher.encrypt(booker.name, "booking_stay_guest.name:$stayRowId")).param("nm", maskName(booker.name))
            .param("p", cipher.encrypt(booker.phoneDigits, "booking_stay_guest.phone:$stayRowId")).param("pm", maskPhone(booker.phoneDigits))
            .update()
    }

    private fun view(bookingId: UUID): BookingView? = jdbc.sql(
        """select b.id, b.booking_no, b.status, b.total_amount, b.hold_expires_at, p.pg_order_id,
                  greatest(0, ceil(extract(epoch from b.hold_expires_at - now())))::bigint as seconds_left,
                  left(coalesce(pr.name, '') || ' ' || coalesce(rt.name, ''), 100) as order_name,
                  (select h.reason from app.booking_status_history h where h.booking_id = b.id order by h.id desc limit 1) as reason
           from app.booking b join app.booking_stay s on s.booking_id = b.id
           join app.payment p on p.booking_id = b.id
           left join app.property pr on pr.id = s.property_id
           left join app.room_type rt on rt.id = s.room_type_id
           where b.id = :id""",
    ).param("id", bookingId).query { rs, _ ->
        BookingView(
            rs.getObject("id", UUID::class.java), rs.getString("booking_no"), rs.getString("status"), rs.getString("pg_order_id"),
            rs.getString("order_name").trim(), rs.getLong("total_amount"), rs.getTimestamp("hold_expires_at")?.toInstant(),
            rs.getString("reason").takeIf { rs.getString("status") == "FAILED" },
            rs.getLong("seconds_left"),
        )
    }.optional().orElse(null)

    private fun refusalOf(bookingId: UUID): Unavailable {
        val reason = jdbc.sql("select reason from app.booking_status_history where booking_id = :id order by id desc limit 1")
            .param("id", bookingId).query(String::class.java).optional().orElse(null)
        return Unavailable.entries.firstOrNull { it.name == reason } ?: Unavailable.SOLD_OUT
    }

    private fun bookingNo(): String = String(CharArray(BOOKING_NO_LENGTH) { ALPHABET[random.nextInt(ALPHABET.length)] })

    private fun ResultSet.toDetail() = BookingDetail(
        bookingNo = getString("booking_no"),
        status = getString("status"),
        stayId = getObject("property_id", UUID::class.java),
        stayName = getString("stay_name"),
        roomName = getString("room_name"),
        planName = getString("plan_name"),
        checkIn = getObject("check_in", LocalDate::class.java),
        checkOut = getObject("check_out", LocalDate::class.java),
        rooms = getInt("quantity"),
        adults = getInt("adults"),
        children = getInt("children"),
        amount = getLong("total_amount").takeUnless { wasNull() },
        orderId = getString("pg_order_id"),
        orderName = listOfNotNull(getString("stay_name"), getString("room_name")).joinToString(" ").take(MAX_ORDER_NAME).ifBlank { null },
        paymentStatus = getString("payment_status"),
        paymentMethod = getString("method"),
        holdExpiresAt = getTimestamp("hold_expires_at")?.toInstant(),
        bookerNameMasked = getString("name_masked"),
        createdAt = getTimestamp("created_at").toInstant(),
    )

    companion object {
        const val PG_RECEIVABLE = "1100"
        const val CUSTOMER_ADVANCE = "2300"
        private const val BOOKING_NO_LENGTH = 10
        private const val ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0/O, 1/I: read out over the phone
        private const val MAX_CODE = 64
        private const val MAX_ORDER_NAME = 100
        private const val MAX_ACTIVE_HOLDS = 2

        fun workflowId(bookingId: UUID) = "booking-$bookingId"

        /** Sent to the PG as Idempotency-Key: the same order is approved at most once, however often we retry. */
        fun confirmKey(orderId: String) = "confirm-$orderId"

        private val DETAIL_SQL = """
            select b.booking_no, b.status, b.total_amount, b.hold_expires_at, b.created_at,
                   s.property_id, s.check_in, s.check_out, s.quantity, s.adults, s.children,
                   pr.name as stay_name, rt.name as room_name, rp.name as plan_name,
                   p.pg_order_id, p.status as payment_status, p.method, c.name_masked
            from app.booking b
            join app.booking_stay s on s.booking_id = b.id
            left join app.property pr on pr.id = s.property_id
            left join app.room_type rt on rt.id = s.room_type_id
            left join app.rate_plan rp on rp.id = s.rate_plan_id
            left join app.payment p on p.booking_id = b.id
            left join app.booking_contact c on c.booking_id = b.id
            where b.booking_no = :no"""
    }
}

enum class ReleaseOutcome { EXPIRED, DECLINED, PAYMENT_UNCONFIRMED, NOT_STARTED }
