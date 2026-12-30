package com.o2otravel.api.booking

import com.o2otravel.api.BadRequestException
import com.o2otravel.api.ConflictException
import com.o2otravel.api.ForbiddenException
import com.o2otravel.api.NotFoundException
import com.o2otravel.api.PaymentDeclinedException
import com.o2otravel.api.TestcontainersConfiguration
import com.o2otravel.api.crypto.PiiCipher
import com.o2otravel.api.db.Actor
import com.o2otravel.api.db.ActorTransactions
import com.o2otravel.api.db.DbRole
import com.sun.net.httpserver.HttpServer
import com.zaxxer.hikari.HikariDataSource
import io.temporal.client.WorkflowClient
import io.temporal.client.WorkflowClientOptions
import io.temporal.testing.TestEnvironmentOptions
import io.temporal.testing.TestWorkflowEnvironment
import java.net.InetSocketAddress
import java.security.SecureRandom
import java.time.Duration
import java.time.LocalDate
import java.time.ZoneId
import java.util.Base64
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.spec.SecretKeySpec
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue
import org.junit.jupiter.api.condition.EnabledIf
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.dao.DataAccessException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.context.bean.override.convention.TestBean
import org.springframework.transaction.support.TransactionTemplate
import org.testcontainers.postgresql.PostgreSQLContainer

/**
 * The whole booking saga against real PostgreSQL + RLS, Temporal's in-memory test server and a fake Toss
 * (docs/11 A8): button mashing, two people on the last room, expiry, decline, another customer's booking.
 */
@Import(TestcontainersConfiguration::class)
@SpringBootTest
@EnabledIf(
    "com.o2otravel.api.TestcontainersConfiguration#dbAvailable",
    disabledReason = "BOOKING NOT VERIFIED: needs Docker and the private db/ folder",
)
class BookingFlowTest @Autowired constructor(
    private val service: BookingService,
    private val store: BookingStore,
    private val actors: ActorTransactions,
    private val cipher: PiiCipher,
    private val jdbc: JdbcClient,
    payments: PaymentActivities,
    bookingSteps: BookingActivities,
    private val pg: PostgreSQLContainer,
) {
    private val owner = JdbcClient.create(DriverManagerDataSource(TestcontainersConfiguration.o2oUrl(pg), pg.username, pg.password))
    private val day0: LocalDate = LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(30)

    init {
        synchronized(BookingFlowTest::class) {
            if (!workerStarted) {
                ENV.newWorker(BOOKING_TASK_QUEUE).apply {
                    registerWorkflowImplementationTypes(BookingWorkflowImpl::class.java)
                    registerActivitiesImplementations(payments, bookingSteps)
                }
                ENV.start()
                workerStarted = true
            }
        }
        // One active PII key, wrapped by the KEK the app was started with.
        owner.sql(
            """insert into app.crypto_key (key_id, purpose, algorithm, wrapped_dek, kek_ref)
               values (1, 'PII', 'AES-256-GCM', :w, 'test') on conflict do nothing""",
        ).param("w", WRAPPED_DEK).update()
        TOSS.reset()
    }

    // --- fixtures (superuser, bypasses RLS) ---

    private data class Room(val stay: UUID, val roomType: UUID, val plan: UUID)

    private fun room(total: Int = 1, prices: List<Long> = listOf(100_000, 120_000)): Room {
        val tenant = owner.sql(
            "insert into app.tenant (legal_name, display_name, business_reg_no, commission_rate_bp, status) values ('t', 't', :r, 1500, 'ACTIVE') returning id",
        ).param("r", (1_000_000_000L + (Math.random() * 8_999_999_999L).toLong()).toString()).query(UUID::class.java).single()
        val region = "b" + UUID.randomUUID().toString().replace("-", "").take(12)
        owner.sql("insert into app.region (id, name, country_code, domestic) values (:id, '테스트', 'KR', true)").param("id", region).update()
        val stay = owner.sql(
            "insert into app.property (tenant_id, name, property_type, address, status, region_id) values (:t, '테스트 호텔', 'HOTEL', '주소', 'LISTED', :r) returning id",
        ).param("t", tenant).param("r", region).query(UUID::class.java).single()
        val roomType = owner.sql(
            "insert into app.room_type (tenant_id, property_id, name, base_occupancy, max_occupancy) values (:t, :p, '디럭스', 2, 2) returning id",
        ).param("t", tenant).param("p", stay).query(UUID::class.java).single()
        val plan = owner.sql(
            "insert into app.rate_plan (tenant_id, property_id, name) values (:t, :p, '기본') returning id",
        ).param("t", tenant).param("p", stay).query(UUID::class.java).single()
        prices.forEachIndexed { i, price ->
            val date = day0.plusDays(i.toLong())
            owner.sql("insert into app.room_inventory (tenant_id, room_type_id, stay_date, total_rooms) values (:t, :r, :d, :n)")
                .param("t", tenant).param("r", roomType).param("d", date).param("n", total).update()
            owner.sql("insert into app.daily_rate (tenant_id, room_type_id, rate_plan_id, stay_date, price) values (:t, :r, :p, :d, :price)")
                .param("t", tenant).param("r", roomType).param("p", plan).param("d", date).param("price", price).update()
        }
        return Room(stay, roomType, plan)
    }

    private fun customer(onboarded: Boolean = true): Actor {
        val id = owner.sql("insert into app.app_user (idp_subject, user_type) values (:s, 'CUSTOMER') returning id")
            .param("s", "kc-" + UUID.randomUUID()).query(UUID::class.java).single()
        if (onboarded) {
            listOf("TERMS", "PRIVACY_REQUIRED", "AGE_OVER_14").forEach { type ->
                owner.sql("insert into app.consent_record (user_id, consent_type, document_version, agreed, channel) values (:u, :t, '2026-12-30', true, 'WEB')")
                    .param("u", id).param("t", type).update()
            }
        }
        return Actor(DbRole.CUSTOMER, id)
    }

    private fun body(r: Room, phone: String = "010-1234-5678") = CreateBookingBody(
        stayId = r.stay, roomTypeId = r.roomType, ratePlanId = r.plan,
        checkIn = day0.toString(), checkOut = day0.plusDays(2).toString(), rooms = 1, adults = 2, children = 0,
        booker = BookerBody("홍길동", "hong@example.com", phone), agreeThirdParty = true,
    )

    private fun key() = UUID.randomUUID().toString()

    private fun inventory(r: Room): List<Pair<Int, Int>> = owner.sql(
        "select sold, held from app.room_inventory where room_type_id = :r order by stay_date",
    ).param("r", r.roomType).query { rs, _ -> rs.getInt("sold") to rs.getInt("held") }.list()

    private fun status(table: String, bookingNo: String): String = owner.sql(
        "select t.status from app.$table t join app.booking b on b.id = t.booking_id where b.booking_no = :no",
    ).param("no", bookingNo).query(String::class.java).single()

    private fun bookingStatus(no: String) = owner.sql("select status from app.booking where booking_no = :no").param("no", no).query(String::class.java).single()

    private fun confirmBody(view: BookingView, amount: Long? = view.amount) = PaymentConfirmBody("pk_${view.bookingNo}", view.orderId, amount)

    // --- tests ---

    @Test
    fun `booking holds, payment confirms, and the ledger balances`() {
        val r = room()
        val me = customer()

        val view = service.create(me, key(), body(r), "127.0.0.1")

        assertEquals("HELD", view.status)
        assertEquals(220_000, view.amount)
        assertEquals("O2O-${view.bookingNo}", view.orderId)
        assertEquals(listOf(0 to 1, 0 to 1), inventory(r))

        val confirmed = service.confirm(me, view.bookingNo, confirmBody(view))

        assertEquals("CONFIRMED", confirmed.status)
        assertEquals(listOf(1 to 0, 1 to 0), inventory(r))
        assertEquals("APPROVED", status("payment", view.bookingNo))
        assertEquals("CONFIRMED", status("booking_stay", view.bookingNo))
        val ledger = owner.sql(
            """select l.account_code, l.debit, l.credit from app.journal_line l join app.journal_entry e on e.id = l.entry_id
               join app.payment p on p.id = e.source_id join app.booking b on b.id = p.booking_id
               where b.booking_no = :no order by l.account_code""",
        ).param("no", view.bookingNo).query { rs, _ -> Triple(rs.getString(1), rs.getLong(2), rs.getLong(3)) }.list()
        assertEquals(listOf(Triple("1100", 220_000L, 0L), Triple("2300", 0L, 220_000L)), ledger)
        assertEquals(1, TOSS.confirms.get())
        assertEquals("confirm-O2O-${view.bookingNo}", TOSS.lastIdempotencyKey)
        // Only the card BIN is kept; the PG's own mask is masked again before it is stored (V5 CHECK).
        assertEquals("433012**********", owner.sql("select p.card_number_masked from app.payment p join app.booking b on b.id = p.booking_id where b.booking_no = :no")
            .param("no", view.bookingNo).query(String::class.java).single())

        // Refreshing the success page: same answer, the PG is not asked again.
        assertEquals("CONFIRMED", service.confirm(me, view.bookingNo, confirmBody(view)).status)
        assertEquals(1, TOSS.confirms.get())
    }

    @Test
    fun `mashing the button with one key makes one booking`() {
        val r = room(total = 5)
        val me = customer()
        val k = key()
        val pool = Executors.newFixedThreadPool(6)
        val start = CountDownLatch(1)

        val numbers = (1..6).map { pool.submit<String> { start.await(); service.create(me, k, body(r), "127.0.0.1").bookingNo } }
        start.countDown()
        val distinct = numbers.map { it.get() }.toSet()
        pool.shutdown()

        assertEquals(1, distinct.size)
        assertEquals(1, owner.sql("select count(*) from app.booking where customer_user_id = :u").param("u", me.userId).query(Int::class.java).single())
        assertEquals(listOf(0 to 1, 0 to 1), inventory(r))
    }

    @Test
    fun `the same key with different details is refused`() {
        val r = room(total = 3)
        val me = customer()
        val k = key()
        service.create(me, k, body(r), "127.0.0.1")

        assertFailsWith<IdempotencyConflictException> { service.create(me, k, body(r, phone = "010-9999-8888"), "127.0.0.1") }
    }

    @Test
    fun `two people on the last room - exactly one gets it`() {
        val r = room(total = 1)
        // Own pool with several connections, so the two holds really run at the same time in the database.
        HikariDataSource().apply {
            jdbcUrl = TestcontainersConfiguration.o2oUrl(pg); username = "o2o_app"; password = "test"; maximumPoolSize = 4
        }.use { ds ->
            val pooledJdbc = JdbcClient.create(ds)
            val parallel = BookingStore(ActorTransactions(TransactionTemplate(DataSourceTransactionManager(ds)), pooledJdbc), pooledJdbc, PiiCipher(pooledJdbc, KEK))
            val ids = (1..2).map { parallel.createPending(customer(), body(r).validate(LocalDate.now(ZoneId.of("Asia/Seoul"))), key(), "v", "127.0.0.1") }
            val start = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(2)

            val results = ids.map { id -> pool.submit<HoldResult> { start.await(); parallel.hold(id, Duration.ofMinutes(10)) } }
            start.countDown()
            val outcomes = results.map { it.get() }
            pool.shutdown()

            assertEquals(1, outcomes.count { it is HoldResult.Held })
            assertEquals(Unavailable.SOLD_OUT, outcomes.filterIsInstance<HoldResult.Refused>().single().reason)
        }
        assertEquals(listOf(0 to 1, 0 to 1), inventory(r))
    }

    @Test
    fun `no payment in 10 minutes gives the room back`() {
        val r = room()
        val me = customer()
        val view = service.create(me, key(), body(r), "127.0.0.1")

        ENV.sleep(Duration.ofMinutes(11))
        awaitStatus(view.bookingNo, "FAILED")

        assertEquals(listOf(0 to 0, 0 to 0), inventory(r))
        assertEquals("EXPIRED", status("payment", view.bookingNo))
        assertEquals("EXPIRED", owner.sql("select h.status from app.inventory_hold h join app.booking_stay s on s.id = h.booking_stay_id join app.booking b on b.id = s.booking_id where b.booking_no = :no")
            .param("no", view.bookingNo).query(String::class.java).single())
        val late = assertFailsWith<ConflictException> { service.confirm(me, view.bookingNo, confirmBody(view)) }
        assertEquals("BOOKING_EXPIRED", late.code)
        assertEquals(0, TOSS.confirms.get())
    }

    @Test
    fun `a declined card gives the room back and records why`() {
        TOSS.decline = true
        val r = room()
        val me = customer()
        val view = service.create(me, key(), body(r), "127.0.0.1")

        val e = assertFailsWith<PaymentDeclinedException> { service.confirm(me, view.bookingNo, confirmBody(view)) }

        assertEquals("REJECT_CARD_PAYMENT", e.code)
        assertEquals("FAILED", bookingStatus(view.bookingNo))
        assertEquals(listOf(0 to 0, 0 to 0), inventory(r))
        assertEquals("REJECT_CARD_PAYMENT", owner.sql(
            "select t.failure_code from app.payment_transaction t join app.payment p on p.id = t.payment_id join app.booking b on b.id = p.booking_id where b.booking_no = :no",
        ).param("no", view.bookingNo).query(String::class.java).single())
    }

    @Test
    fun `a changed amount is refused before the PG is called`() {
        val r = room()
        val me = customer()
        val view = service.create(me, key(), body(r), "127.0.0.1")

        assertFailsWith<BadRequestException> { service.confirm(me, view.bookingNo, confirmBody(view, amount = 100)) }
        assertEquals(0, TOSS.confirms.get())
        assertEquals("HELD", bookingStatus(view.bookingNo))
    }

    @Test
    fun `another customer's booking does not exist for them`() {
        val r = room()
        val view = service.create(customer(), key(), body(r), "127.0.0.1")
        val stranger = customer()

        assertFailsWith<NotFoundException> { service.detail(stranger, view.bookingNo) }
        assertFailsWith<NotFoundException> { service.confirm(stranger, view.bookingNo, confirmBody(view)) }
    }

    @Test
    fun `the customer role cannot set money or skip the saga`() {
        val r = room()
        val me = customer()
        val view = service.create(me, key(), body(r), "127.0.0.1")

        assertFailsWith<DataAccessException> {
            actors.run(me) { jdbc.sql("update app.booking set total_amount = 1 where booking_no = :no").param("no", view.bookingNo).update() }
        }
        assertFailsWith<DataAccessException> {
            actors.run(me) { jdbc.sql("update app.room_inventory set held = 0 where room_type_id = :r").param("r", r.roomType).update() }
        }
    }

    @Test
    fun `booker details are stored encrypted, bound to their row`() {
        val r = room()
        val me = customer()
        val view = service.create(me, key(), body(r), "127.0.0.1")

        val (blob, masked) = owner.sql("select name_enc, name_masked from app.booking_contact where booking_id = :b")
            .param("b", view.bookingId).query { rs, _ -> rs.getBytes(1) to rs.getString(2) }.single()

        assertEquals("홍*동", masked)
        assertFalse(String(blob, Charsets.UTF_8).contains("홍길동"))
        assertEquals("홍길동", actors.run(me) { cipher.decrypt(blob, "booking_contact.name:${view.bookingId}") })
        // Same ciphertext presented as another row's or another column's value does not decrypt.
        assertFailsWith<com.o2otravel.api.crypto.PiiIntegrityException> { actors.run(me) { cipher.decrypt(blob, "booking_contact.name:${UUID.randomUUID()}") } }
        assertFailsWith<com.o2otravel.api.crypto.PiiIntegrityException> { actors.run(me) { cipher.decrypt(blob, "booking_contact.email:${view.bookingId}") } }
        val consents = owner.sql("select count(*) from app.consent_record where user_id = :u and consent_type = 'THIRD_PARTY_PARTNER' and agreed")
            .param("u", me.userId).query(Int::class.java).single()
        assertEquals(1, consents)
    }

    @Test
    fun `members who have not finished sign-up cannot book`() {
        assertFailsWith<ForbiddenException> { service.create(customer(onboarded = false), key(), body(room()), "127.0.0.1") }
    }

    @Test
    fun `a sold out request fails cleanly and replays the same refusal`() {
        val r = room(total = 1)
        service.create(customer(), key(), body(r), "127.0.0.1")
        val me = customer()
        val k = key()

        repeat(2) {
            val e = assertFailsWith<ConflictException> { service.create(me, k, body(r), "127.0.0.1") }
            assertEquals("SOLD_OUT", e.code)
        }
        assertEquals(listOf(0 to 1, 0 to 1), inventory(r))
    }

    @Test
    fun `a slow PG answers processing, then the booking confirms on its own`() {
        TOSS.delayMs = (CONFIRM_WAIT_SECONDS + 2) * 1000
        val r = room()
        val me = customer()
        val view = service.create(me, key(), body(r), "127.0.0.1")

        assertEquals("PROCESSING", service.confirm(me, view.bookingNo, confirmBody(view)).status)

        awaitStatus(view.bookingNo, "CONFIRMED")
        assertEquals("CONFIRMED", service.confirm(me, view.bookingNo, confirmBody(view)).status)
        assertEquals(1, TOSS.confirms.get())
    }

    @Test
    fun `one customer cannot hold more than two unpaid bookings`() {
        val r = room(total = 5)
        val me = customer()
        repeat(2) { service.create(me, key(), body(r), "127.0.0.1") }

        val e = assertFailsWith<ConflictException> { service.create(me, key(), body(r), "127.0.0.1") }

        assertEquals("TOO_MANY_HOLDS", e.code)
        assertEquals(listOf(0 to 2, 0 to 2), inventory(r))
    }

    private fun awaitStatus(bookingNo: String, expected: String) {
        val deadline = System.currentTimeMillis() + AWAIT_MS
        while (bookingStatus(bookingNo) != expected) {
            assertTrue(System.currentTimeMillis() < deadline, "booking $bookingNo never became $expected")
            Thread.sleep(POLL_MS)
        }
    }

    /** Fake Toss: approves (or declines) and counts confirm calls. */
    class FakeToss {
        val confirms = AtomicInteger()
        @Volatile var decline = false
        @Volatile var lastIdempotencyKey: String? = null
        @Volatile var delayMs = 0L
        private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
            createContext("/v1/payments/confirm") { ex ->
                confirms.incrementAndGet()
                lastIdempotencyKey = ex.requestHeaders.getFirst("Idempotency-Key")
                val req = ex.requestBody.readAllBytes().toString(Charsets.UTF_8)
                val order = Regex("\"orderId\":\"([^\"]+)\"").find(req)!!.groupValues[1]
                val amount = Regex("\"amount\":(\\d+)").find(req)!!.groupValues[1]
                val paymentKey = Regex("\"paymentKey\":\"([^\"]+)\"").find(req)!!.groupValues[1]
                Thread.sleep(delayMs)
                val (code, reply) = if (decline) 400 to """{"code":"REJECT_CARD_PAYMENT","message":"한도초과"}"""
                else 200 to """{"paymentKey":"$paymentKey","orderId":"$order","status":"DONE","totalAmount":$amount,"method":"카드",""" +
                    """"approvedAt":"2027-01-01T00:00:00+09:00","card":{"issuerCode":"61","number":"43301234****123*"}}"""
                val bytes = reply.toByteArray()
                ex.sendResponseHeaders(code, bytes.size.toLong())
                ex.responseBody.use { it.write(bytes) }
            }
            start()
        }
        val base = "http://127.0.0.1:${server.address.port}"

        fun reset() { confirms.set(0); decline = false; lastIdempotencyKey = null; delayMs = 0 }
    }

    companion object {
        private const val AWAIT_MS = 10_000L
        private const val POLL_MS = 100L
        private const val CONFIRM_WAIT_SECONDS = 2L
        @Volatile private var workerStarted = false

        val ENV: TestWorkflowEnvironment = TestWorkflowEnvironment.newInstance(
            TestEnvironmentOptions.newBuilder()
                .setWorkflowClientOptions(WorkflowClientOptions.newBuilder().setDataConverter(TemporalConfig.dataConverter()).build())
                .build(),
        )
        val TOSS = FakeToss()
        val KEK: String = Base64.getEncoder().encodeToString(ByteArray(32).also(SecureRandom()::nextBytes))
        val WRAPPED_DEK: ByteArray = Cipher.getInstance("AESWrap").apply {
            init(Cipher.WRAP_MODE, SecretKeySpec(Base64.getDecoder().decode(KEK), "AES"))
        }.wrap(KeyGenerator.getInstance("AES").apply { init(256) }.generateKey())

        @JvmStatic
        fun workflowClient(): WorkflowClient = ENV.workflowClient

        @JvmStatic
        @DynamicPropertySource
        fun props(registry: DynamicPropertyRegistry) {
            registry.add("o2o.pii.kek") { KEK }
            registry.add("toss.secret-key") { "test_gsk_flow" }
            registry.add("toss.api-base") { TOSS.base }
            registry.add("o2o.booking.confirm-wait-seconds") { CONFIRM_WAIT_SECONDS }
        }
    }

    @TestBean(methodName = "workflowClient")
    lateinit var workflowClient: WorkflowClient
}
