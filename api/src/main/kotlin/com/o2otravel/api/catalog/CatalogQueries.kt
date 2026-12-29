package com.o2otravel.api.catalog

import com.o2otravel.api.db.ActorTransactions
import java.sql.ResultSet
import java.time.LocalDate
import java.util.UUID
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import tools.jackson.databind.ObjectMapper

data class StayImage(val url: String, val alt: String)

data class OnsiteFee(val label: String, val amount: Long)

/** NIGHT_FROM: lowest one-night price in the next 30 days (no dates chosen). STAY_TOTAL: the chosen nights × rooms. */
enum class PriceBasis { NIGHT_FROM, STAY_TOTAL }

/** Amounts are what the customer pays, VAT included, in KRW (docs/10 A2-3). compareAmount only when every night has one. */
data class StayPrice(val basis: PriceBasis, val amount: Long, val compareAmount: Long?, val nights: Int, val rooms: Int, val roomName: String)

data class StaySummary(
    val id: UUID,
    val name: String,
    val kind: String,
    val regionId: String,
    val regionName: String,
    val area: String?,
    val image: StayImage?,
    // Reviews arrive with completed stays (step 8); never invented (docs/10 A2-10).
    val rating: Double?,
    val reviewCount: Int,
    val price: StayPrice?,
    val freeCancel: Boolean,
    val breakfast: Boolean,
    val onsiteFees: List<OnsiteFee>,
)

data class StayPage(val items: List<StaySummary>, val total: Int, val page: Int, val size: Int)

data class RoomTypeInfo(val id: UUID, val name: String, val beds: String, val baseOccupancy: Int, val maxOccupancy: Int)

data class StayDetail(
    val id: UUID,
    val name: String,
    val kind: String,
    val regionId: String,
    val regionName: String,
    val area: String?,
    val address: String,
    val description: String,
    val amenities: List<String>,
    val images: List<StayImage>,
    val checkIn: String,
    val checkOut: String,
    val onsiteFees: List<OnsiteFee>,
    val rating: Double?,
    val reviewCount: Int,
    val rooms: List<RoomTypeInfo>,
)

/** MIN_STAY: rooms exist, but the check-in night needs more nights than asked (see [StayOffer.minStay]). */
enum class Unavailable { SOLD_OUT, OCCUPANCY, MIN_STAY }

/** One sellable unit: a room type under a rate plan (docs/10 A2-5). */
data class StayOffer(
    val roomTypeId: UUID,
    val ratePlanId: UUID,
    val roomName: String,
    val planName: String,
    val beds: String,
    val maxOccupancy: Int,
    val breakfast: Boolean,
    val refundable: Boolean,
    /** Free cancellation until this many days before check-in; null = no free window. */
    val freeCancelDays: Int?,
    /** Nights the check-in night's rate requires. */
    val minStay: Int,
    val available: Boolean,
    val unavailableReason: Unavailable?,
    val total: Long?,
    val compareTotal: Long?,
)

/**
 * Read-only catalog SQL, always as o2o_catalog_api (RLS shows only LISTED properties and active rooms/plans).
 * Every value reaches SQL as a bind parameter; the only spliced text is the fixed ORDER BY of [StaySort].
 */
@Repository
class CatalogQueries(private val actors: ActorTransactions, private val jdbc: JdbcClient, private val json: ObjectMapper) {

    fun list(request: StayListRequest, today: LocalDate): List<StaySummary> = actors.readCatalog {
        jdbc.sql(LIST_SQL)
            .param("freeCancel", request.freeCancel)
            .param("breakfast", request.breakfast)
            .param("region", request.region)
            .param("ids", request.ids?.joinToString(","))
            .param("domestic", request.domestic)
            .param("size", request.size)
            .param("today", today)
            .param("until", today.plusDays(StayLimits.FROM_PRICE_DAYS.toLong()))
            .query { rs, _ -> summary(rs, PriceBasis.NIGHT_FROM, nights = 1, rooms = 1) }
            .list()
    }

    fun search(request: StaySearchRequest, today: LocalDate): StayPage = actors.readCatalog {
        val stay = request.stay
        // Always one row: the count, plus a page row when there is one (empty page past the end keeps the total).
        val rows = jdbc.sql(SEARCH_SQL.replace(ORDER_MARK, if (request.sort == StaySort.PRICE) BY_PRICE else BY_REGISTRATION))
            .param("region", request.region)
            .param("perRoom", stay.guestsPerRoom)
            .param("freeCancel", request.freeCancel)
            .param("breakfast", request.breakfast)
            .param("size", request.size)
            .param("offset", request.offset)
            .param("today", today)
            .stayParams(stay)
            .query { rs, _ -> rs.getInt("total") to rs.getObject("id")?.let { summary(rs, PriceBasis.STAY_TOTAL, stay.nights, stay.rooms) } }
            .list()
        StayPage(rows.mapNotNull { it.second }, rows.firstOrNull()?.first ?: 0, request.page, request.size)
    }

    fun detail(id: UUID): StayDetail? = actors.readCatalog {
        val property = jdbc.sql(
            """select p.id, p.name, p.property_type, p.region_id, g.name as region_name, p.area, p.address, p.description,
                      p.amenities, to_char(p.check_in_time, 'HH24:MI') as check_in, to_char(p.check_out_time, 'HH24:MI') as check_out,
                      p.onsite_fees::text as onsite_fees
               from app.property p join app.region g on g.id = p.region_id where p.id = :id""",
        ).param("id", id).query { rs, _ -> rs.toDetailHead() }.optional().orElse(null) ?: return@readCatalog null
        val images = jdbc.sql("select url, alt from app.property_image where property_id = :id order by sort_order, id")
            .param("id", id).query { rs, _ -> StayImage(rs.getString("url"), rs.getString("alt")) }.list()
        val rooms = jdbc.sql(
            """select id, name, bed_summary, base_occupancy, max_occupancy from app.room_type
               where property_id = :id order by base_occupancy, name""",
        ).param("id", id).query { rs, _ ->
            RoomTypeInfo(rs.getObject("id", UUID::class.java), rs.getString("name"), rs.getString("bed_summary"),
                rs.getInt("base_occupancy"), rs.getInt("max_occupancy"))
        }.list()
        property.copy(images = images, rooms = rooms)
    }

    /** Null when the property is not visible (unlisted or unknown), so the caller can answer 404. */
    fun offers(id: UUID, stay: StayRequest, today: LocalDate): List<StayOffer>? = actors.readCatalog {
        val visible = jdbc.sql("select count(*) from app.property where id = :id").param("id", id).query(Int::class.java).single() > 0
        if (!visible) return@readCatalog null
        jdbc.sql(OFFERS_SQL).param("pid", id).param("today", today).stayParams(stay).query { rs, _ ->
            val total = rs.getLong("total").takeUnless { rs.wasNull() }
            val maxOccupancy = rs.getInt("max_occupancy")
            val minStay = rs.getInt("min_stay").takeUnless { rs.wasNull() } ?: 1
            val reason = when {
                maxOccupancy < stay.guestsPerRoom -> Unavailable.OCCUPANCY
                total == null && minStay > stay.nights -> Unavailable.MIN_STAY
                total == null -> Unavailable.SOLD_OUT
                else -> null
            }
            StayOffer(
                roomTypeId = rs.getObject("room_type_id", UUID::class.java),
                ratePlanId = rs.getObject("rate_plan_id", UUID::class.java),
                roomName = rs.getString("room_name"),
                planName = rs.getString("plan_name"),
                beds = rs.getString("bed_summary"),
                maxOccupancy = maxOccupancy,
                breakfast = rs.getBoolean("breakfast"),
                refundable = rs.getBoolean("refundable"),
                freeCancelDays = rs.getInt("free_days").takeUnless { rs.wasNull() },
                minStay = minStay,
                available = reason == null,
                unavailableReason = reason,
                total = total.takeIf { reason == null },
                compareTotal = rs.getLong("compare_total").takeUnless { rs.wasNull() || reason != null },
            )
        }.list()
    }

    private fun JdbcClient.StatementSpec.stayParams(stay: StayRequest) =
        param("checkIn", stay.checkIn).param("checkOut", stay.checkOut).param("nights", stay.nights).param("rooms", stay.rooms)

    private fun summary(rs: ResultSet, basis: PriceBasis, nights: Int, rooms: Int): StaySummary {
        val amount = rs.getLong("amount").takeUnless { rs.wasNull() }
        val compare = rs.getLong("compare_amount").takeUnless { rs.wasNull() }
        return StaySummary(
            id = rs.getObject("id", UUID::class.java),
            name = rs.getString("name"),
            kind = rs.getString("property_type"),
            regionId = rs.getString("region_id"),
            regionName = rs.getString("region_name"),
            area = rs.getString("area"),
            image = rs.getString("image_url")?.let { StayImage(it, rs.getString("image_alt")) },
            rating = null,
            reviewCount = 0,
            price = amount?.let { StayPrice(basis, it, compare, nights, rooms, rs.getString("room_name")) },
            freeCancel = rs.getBoolean("free_cancel"),
            breakfast = rs.getBoolean("breakfast"),
            onsiteFees = onsiteFees(rs.getString("onsite_fees")),
        )
    }

    private fun ResultSet.toDetailHead() = StayDetail(
        id = getObject("id", UUID::class.java),
        name = getString("name"),
        kind = getString("property_type"),
        regionId = getString("region_id"),
        regionName = getString("region_name"),
        area = getString("area"),
        address = getString("address"),
        description = getString("description"),
        amenities = (getArray("amenities").array as Array<*>).filterIsInstance<String>(),
        images = emptyList(),
        checkIn = getString("check_in"),
        checkOut = getString("check_out"),
        onsiteFees = onsiteFees(getString("onsite_fees")),
        rating = null,
        reviewCount = 0,
        rooms = emptyList(),
    )

    /** Partner-entered JSON: keep only well-formed entries instead of failing the whole page. */
    private fun onsiteFees(raw: String?): List<OnsiteFee> {
        val node = raw?.let { runCatching { json.readTree(it) }.getOrNull() } ?: return emptyList()
        if (!node.isArray) return emptyList()
        return node.mapNotNull { fee ->
            val label = fee.get("label")?.takeIf { it.isString }?.asString()
            val amount = fee.get("amount")?.takeIf { it.isIntegralNumber && it.canConvertToLong() }?.asLong()
            if (label.isNullOrBlank() || amount == null || amount < 0) null else OnsiteFee(label, amount)
        }
    }

    private companion object {
        const val ORDER_MARK = "/*ORDER*/"
        const val BY_REGISTRATION = "p.created_at, p.id"
        const val BY_PRICE = "b.total_per_room, p.created_at, p.id"

        /**
         * Free cancellation until this many days before [checkIn] (the smallest 0%-fee threshold, i.e. the latest
         * deadline), only for refundable plans and only while that deadline is today or later. Malformed or
         * out-of-range partner entries are skipped, so one bad row never fails the whole query.
         */
        fun freeDays(checkIn: String) = """case when rp.refundable then (
              select min(floor((e ->> 'days_before')::numeric))::int from jsonb_array_elements(rp.cancellation_policy) e
              where jsonb_typeof(e -> 'days_before') = 'number' and jsonb_typeof(e -> 'fee_pct') = 'number'
                and (e ->> 'fee_pct')::numeric = 0
                and (e ->> 'days_before')::numeric between 0 and $MAX_POLICY_DAYS
                and floor((e ->> 'days_before')::numeric) <= $checkIn - cast(:today as date)) end"""

        const val MAX_POLICY_DAYS = 365

        const val SUMMARY_COLS = """p.id, p.name, p.property_type, p.region_id, g.name as region_name, p.area,
              p.onsite_fees::text as onsite_fees, img.url as image_url, img.alt as image_alt"""

        const val FIRST_IMAGE = """left join lateral (select url, alt from app.property_image pi
              where pi.property_id = p.id order by pi.sort_order, pi.id limit 1) img on true"""

        /**
         * (room type, rate plan) pairs that can be sold for EVERY night in [checkIn, checkOut) (docs/10 A2-6):
         * a night with no inventory, too few rooms, stop-sell or a closed rate is missing, so count(*) < nights.
         */
        fun sellable(roomTypes: String) = """
            select r.room_type_id, r.rate_plan_id, sum(r.price) as total_per_room,
                   case when count(r.compare_price) = :nights then sum(r.compare_price) end as compare_per_room
            from app.daily_rate r
            join app.room_inventory i on i.room_type_id = r.room_type_id and i.stay_date = r.stay_date
            where r.stay_date >= :checkIn and r.stay_date < :checkOut and r.currency = 'KRW'
              and not r.closed and not i.stop_sell
              and i.total_rooms - i.sold - i.held - i.out_of_order >= :rooms
              and r.room_type_id in ($roomTypes)
            group by r.room_type_id, r.rate_plan_id
            having count(*) = :nights and max(r.min_stay) filter (where r.stay_date = :checkIn) <= :nights"""

        val SEARCH_SQL = """
            with sellable as (${sellable(
                """select rt.id from app.room_type rt join app.property p on p.id = rt.property_id
                   where (cast(:region as text) is null or p.region_id = :region) and rt.max_occupancy >= :perRoom""",
            )}),
            offers as (
              select rt.property_id, s.total_per_room, s.compare_per_room, rt.name as room_name,
                     rp.meal_plan <> 'ROOM_ONLY' as breakfast, ${freeDays("cast(:checkIn as date)")} as free_days
              from sellable s
              join app.room_type rt on rt.id = s.room_type_id
              join app.rate_plan rp on rp.id = s.rate_plan_id and rp.property_id = rt.property_id),
            best as (
              select distinct on (property_id) * from offers
              where (not :freeCancel or free_days is not null) and (not :breakfast or breakfast)
              order by property_id, total_per_room, room_name),
            counted as (select count(*) as total from best)
            select c.total, x.* from counted c left join lateral (
              select $SUMMARY_COLS, b.total_per_room * :rooms as amount, b.compare_per_room * :rooms as compare_amount,
                     b.room_name, b.breakfast, b.free_days is not null as free_cancel
              from best b join app.property p on p.id = b.property_id join app.region g on g.id = p.region_id
              $FIRST_IMAGE
              order by $ORDER_MARK limit :size offset :offset) x on true"""

        val LIST_SQL = """
            with props as (
              select p.id from app.property p join app.region g on g.id = p.region_id
              where (cast(:region as text) is null or p.region_id = :region)
                and (cast(:ids as text) is null or p.id = any(string_to_array(:ids, ',')::uuid[]))
                and (cast(:domestic as boolean) is null or g.domestic = :domestic)
              order by p.created_at, p.id limit :size),
            nightly as (
              select rt.property_id, r.price, r.compare_price, rt.name as room_name,
                     rp.meal_plan <> 'ROOM_ONLY' as breakfast, ${freeDays("r.stay_date")} as free_days
              from app.daily_rate r
              join app.room_inventory i on i.room_type_id = r.room_type_id and i.stay_date = r.stay_date
              join app.room_type rt on rt.id = r.room_type_id
              join app.rate_plan rp on rp.id = r.rate_plan_id and rp.property_id = rt.property_id
              where rt.property_id in (select id from props)
                and r.stay_date >= :today and r.stay_date < :until and r.currency = 'KRW'
                and not r.closed and r.min_stay = 1
                and not i.stop_sell and i.total_rooms - i.sold - i.held - i.out_of_order >= 1),
            best as (
              select distinct on (property_id) * from nightly
              where (not :freeCancel or free_days is not null) and (not :breakfast or breakfast)
              order by property_id, price, room_name)
            select $SUMMARY_COLS, b.price as amount, b.compare_price as compare_amount, b.room_name,
                   coalesce(b.breakfast, false) as breakfast, b.free_days is not null as free_cancel
            from props q
            join app.property p on p.id = q.id
            join app.region g on g.id = p.region_id
            left join best b on b.property_id = p.id
            $FIRST_IMAGE
            order by p.created_at, p.id"""

        val OFFERS_SQL = """
            with sellable as (${sellable("select id from app.room_type where property_id = :pid")}),
            combos as (
              select distinct r.room_type_id, r.rate_plan_id from app.daily_rate r
              where r.stay_date >= :checkIn and r.stay_date < :checkOut
                and r.room_type_id in (select id from app.room_type where property_id = :pid))
            select rt.id as room_type_id, rp.id as rate_plan_id, rt.name as room_name, rp.name as plan_name, rt.bed_summary,
                   rt.max_occupancy, rp.meal_plan <> 'ROOM_ONLY' as breakfast, rp.refundable,
                   ${freeDays("cast(:checkIn as date)")} as free_days,
                   s.total_per_room * :rooms as total, s.compare_per_room * :rooms as compare_total,
                   (select r.min_stay from app.daily_rate r where r.room_type_id = c.room_type_id
                      and r.rate_plan_id = c.rate_plan_id and r.stay_date = :checkIn) as min_stay
            from combos c
            join app.room_type rt on rt.id = c.room_type_id
            join app.rate_plan rp on rp.id = c.rate_plan_id and rp.property_id = rt.property_id
            left join sellable s on s.room_type_id = c.room_type_id and s.rate_plan_id = c.rate_plan_id
            order by rt.base_occupancy, rt.name, s.total_per_room nulls last, rp.name"""
    }
}
