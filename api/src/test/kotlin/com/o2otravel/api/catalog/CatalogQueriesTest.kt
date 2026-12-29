package com.o2otravel.api.catalog

import com.o2otravel.api.TestcontainersConfiguration
import com.o2otravel.api.db.ActorTransactions
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.jupiter.api.condition.EnabledIf
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.dao.DataAccessException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.testcontainers.postgresql.PostgreSQLContainer

/** Catalog SQL against real PostgreSQL + RLS. Each test gets its own region, so fixtures never meet. */
@Import(TestcontainersConfiguration::class)
@SpringBootTest
@EnabledIf(
    "com.o2otravel.api.TestcontainersConfiguration#dbAvailable",
    disabledReason = "CATALOG NOT VERIFIED: needs Docker and the private db/ folder",
)
class CatalogQueriesTest @Autowired constructor(
    private val catalog: CatalogQueries,
    private val actors: ActorTransactions,
    private val jdbc: JdbcClient,
    pg: PostgreSQLContainer,
) {
    // Superuser connection for fixtures only (bypasses RLS).
    private val owner = JdbcClient.create(DriverManagerDataSource(TestcontainersConfiguration.o2oUrl(pg), pg.username, pg.password))
    private val today: LocalDate = LocalDate.now(ZoneId.of("Asia/Seoul"))
    private val day0: LocalDate = today.plusDays(40)
    private val region = "t" + UUID.randomUUID().toString().replace("-", "").take(12)
    private var created = 0

    init {
        owner.sql("insert into app.region (id, name, country_code, domestic) values (:id, '테스트', 'KR', true)").param("id", region).update()
    }

    private data class Stay(val tenant: UUID, val property: UUID)

    private fun property(name: String, status: String = "LISTED", fees: String = "[]"): Stay {
        val tenant = owner.sql(
            "insert into app.tenant (legal_name, display_name, business_reg_no, commission_rate_bp) values ('테스트', '테스트', :reg, 1500) returning id",
        ).param("reg", (1_000_000_000L + (Math.random() * 8_999_999_999L).toLong()).toString()).query(UUID::class.java).single()
        // Fixed, increasing created_at so "recommended" (registration) order is deterministic.
        val id = owner.sql(
            """insert into app.property (tenant_id, name, property_type, address, status, region_id, onsite_fees, created_at)
               values (:t, :n, 'HOTEL', '주소', :s, :r, cast(:f as jsonb), timestamptz '2026-01-01' + make_interval(mins => :o)) returning id""",
        ).param("t", tenant).param("n", name).param("s", status).param("r", region).param("f", fees).param("o", ++created)
            .query(UUID::class.java).single()
        return Stay(tenant, id)
    }

    private fun room(stay: Stay, name: String = "객실", max: Int = 4, active: Boolean = true): UUID = owner.sql(
        """insert into app.room_type (tenant_id, property_id, name, base_occupancy, max_occupancy, active)
           values (:t, :p, :n, 1, :m, :a) returning id""",
    ).param("t", stay.tenant).param("p", stay.property).param("n", name).param("m", max).param("a", active).query(UUID::class.java).single()

    @Suppress("LongParameterList")
    private fun plan(stay: Stay, name: String = "기본", meal: String = "ROOM_ONLY", refundable: Boolean = true, policy: String = "[]",
                     active: Boolean = true): UUID =
        owner.sql(
            """insert into app.rate_plan (tenant_id, property_id, name, meal_plan, refundable, cancellation_policy, active)
               values (:t, :p, :n, :m, :r, cast(:c as jsonb), :a) returning id""",
        ).param("t", stay.tenant).param("p", stay.property).param("n", name).param("m", meal).param("r", refundable).param("c", policy)
            .param("a", active).query(UUID::class.java).single()

    @Suppress("LongParameterList")
    private fun inventory(stay: Stay, room: UUID, date: LocalDate, total: Int = 2, sold: Int = 0, stopSell: Boolean = false,
                          held: Int = 0, outOfOrder: Int = 0) = owner.sql(
        """insert into app.room_inventory (tenant_id, room_type_id, stay_date, total_rooms, sold, stop_sell, held, out_of_order)
           values (:t, :r, :d, :total, :sold, :stop, :held, :ooo)""",
    ).param("t", stay.tenant).param("r", room).param("d", date).param("total", total).param("sold", sold).param("stop", stopSell)
        .param("held", held).param("ooo", outOfOrder).update()

    @Suppress("LongParameterList")
    private fun rate(stay: Stay, room: UUID, plan: UUID, date: LocalDate, price: Long, compare: Long? = null, closed: Boolean = false, minStay: Int = 1) =
        owner.sql(
            """insert into app.daily_rate (tenant_id, room_type_id, rate_plan_id, stay_date, price, compare_price, closed, min_stay)
               values (:t, :r, :p, :d, :price, :cmp, :closed, :min)""",
        ).param("t", stay.tenant).param("r", room).param("p", plan).param("d", date).param("price", price)
            .param("cmp", compare).param("closed", closed).param("min", minStay).update()

    /** Inventory plus one rate per night, from day0. */
    private fun open(stay: Stay, room: UUID, plan: UUID, prices: List<Long>, compares: List<Long?> = prices.map { null }) {
        prices.forEachIndexed { i, price ->
            val date = day0.plusDays(i.toLong())
            inventory(stay, room, date)
            rate(stay, room, plan, date, price, compares[i])
        }
    }

    /** One sellable property with a two-night rate and a plain plan. */
    private fun simple(name: String, price: Long = 100_000): Stay = property(name).also { s -> open(s, room(s), plan(s), listOf(price, price)) }

    private fun stay(nights: Int = 2, rooms: Int = 1, adults: Int = 2) = StayRequest(day0, day0.plusDays(nights.toLong()), rooms, adults, 0)

    @Suppress("LongParameterList")
    private fun search(stay: StayRequest = stay(), freeCancel: Boolean = false, breakfast: Boolean = false,
                       sort: StaySort = StaySort.RECOMMENDED, page: Int = 1, size: Int = 20) =
        catalog.search(StaySearchRequest(region, stay, freeCancel, breakfast, sort, page, size), today)

    @Test
    fun `total is the sum of nights times rooms and compare shows only when every night has one`() {
        val a = property("A")
        open(a, room(a), plan(a), listOf(100_000, 120_000), listOf(130_000, 150_000))
        val b = property("B")
        open(b, room(b), plan(b), listOf(90_000, 110_000), listOf(95_000, null))

        val recommended = search(stay(rooms = 2, adults = 2))
        val byPrice = search(stay(rooms = 2, adults = 2), sort = StaySort.PRICE)

        assertEquals(listOf("A", "B"), recommended.items.map { it.name })
        assertEquals(listOf("B", "A"), byPrice.items.map { it.name })
        val priceA = recommended.items[0].price!!
        assertEquals(PriceBasis.STAY_TOTAL, priceA.basis)
        assertEquals(440_000, priceA.amount)
        assertEquals(560_000, priceA.compareAmount)
        assertEquals(400_000, recommended.items[1].price!!.amount)
        assertNull(recommended.items[1].price!!.compareAmount)
        assertNull(recommended.items[0].rating)
    }

    @Test
    fun `a stay that cannot be sold for every night is not found`() {
        simple("ok")
        property("soldOut").let { s -> val r = room(s); val p = plan(s)
            inventory(s, r, day0); inventory(s, r, day0.plusDays(1), total = 2, sold = 2)
            rate(s, r, p, day0, 1); rate(s, r, p, day0.plusDays(1), 1) }
        property("stopSell").let { s -> val r = room(s); val p = plan(s)
            inventory(s, r, day0, stopSell = true); inventory(s, r, day0.plusDays(1))
            rate(s, r, p, day0, 1); rate(s, r, p, day0.plusDays(1), 1) }
        property("closed").let { s -> val r = room(s); val p = plan(s)
            inventory(s, r, day0); inventory(s, r, day0.plusDays(1))
            rate(s, r, p, day0, 1); rate(s, r, p, day0.plusDays(1), 1, closed = true) }
        property("minStay").let { s -> val r = room(s); val p = plan(s)
            inventory(s, r, day0); inventory(s, r, day0.plusDays(1))
            rate(s, r, p, day0, 1, minStay = 3); rate(s, r, p, day0.plusDays(1), 1) }
        property("missingNight").let { s -> val r = room(s); val p = plan(s)
            inventory(s, r, day0); inventory(s, r, day0.plusDays(1)); rate(s, r, p, day0, 1) }
        property("occupancy").let { s -> open(s, room(s, max = 2), plan(s), listOf(1, 1)) }
        property("inactiveRoom").let { s -> open(s, room(s, active = false), plan(s), listOf(1, 1)) }
        property("inactivePlan").let { s -> open(s, room(s), plan(s, active = false), listOf(1, 1)) }

        assertEquals(listOf("ok"), search(stay(adults = 3)).items.map { it.name })
    }

    @Test
    fun `every requested room must be free on every night`() {
        val s = property("oneLeft")
        val r = room(s)
        val p = plan(s)
        listOf(day0, day0.plusDays(1)).forEach { inventory(s, r, it, total = 4, sold = 1, held = 1, outOfOrder = 1); rate(s, r, p, it, 50_000) }

        assertEquals(1, search(stay(rooms = 1, adults = 1)).total)
        assertEquals(0, search(stay(rooms = 2, adults = 2)).total)
    }

    @Test
    fun `free cancellation and breakfast filters pick the cheapest matching plan`() {
        val s = property("filters")
        val r = room(s)
        open(s, r, plan(s, "특가", refundable = false), listOf(80_000, 80_000))
        val kept = plan(s, "조식", meal = "BREAKFAST", policy = """[{"days_before":3,"fee_pct":0},{"days_before":1,"fee_pct":50}]""")
        listOf(day0, day0.plusDays(1)).forEach { rate(s, r, kept, it, 100_000) }

        val any = search().items.single()
        val filtered = search(freeCancel = true, breakfast = true).items.single()

        assertEquals(160_000, any.price!!.amount)
        assertEquals(false, any.freeCancel)
        assertEquals(200_000, filtered.price!!.amount)
        assertTrue(filtered.freeCancel && filtered.breakfast)
    }

    @Test
    fun `pages keep the total even past the end`() {
        listOf("p1", "p2", "p3").forEach { simple(it) }

        val second = search(page = 2, size = 2)
        val past = search(page = 5, size = 2)

        assertEquals(listOf("p3"), second.items.map { it.name })
        assertEquals(3, second.total)
        assertEquals(emptyList(), past.items)
        assertEquals(3, past.total)
    }

    @Test
    fun `unlisted stays are invisible everywhere`() {
        val hidden = property("hidden", status = "UNLISTED")
        open(hidden, room(hidden), plan(hidden), listOf(1, 1))

        assertEquals(0, search().total)
        assertEquals(emptyList(), catalog.list(StayListRequest(null, listOf(hidden.property), null, 1), today))
        assertNull(catalog.detail(hidden.property))
        assertNull(catalog.offers(hidden.property, stay(), today))
    }

    @Test
    fun `list shows the lowest bookable one-night price in the next 30 days`() {
        val s = property("from")
        val r = room(s)
        val p = plan(s)
        fun night(ahead: Long, price: Long, sold: Int = 0, minStay: Int = 1) =
            today.plusDays(ahead).let { inventory(s, r, it, total = 1, sold = sold); rate(s, r, p, it, price, minStay = minStay) }
        night(5, 50_000, minStay = 2)
        night(6, 60_000, sold = 1)
        night(7, 80_000)
        night(45, 10_000)
        property("noRates")

        val items = catalog.list(StayListRequest(region, null, null, 10), today)

        assertEquals(listOf("from", "noRates"), items.map { it.name })
        assertEquals(PriceBasis.NIGHT_FROM, items[0].price!!.basis)
        assertEquals(80_000, items[0].price!!.amount)
        assertNull(items[1].price)
    }

    @Test
    fun `offers explain why a room cannot be booked`() {
        val s = property("offers")
        val small = room(s, "스탠다드", max = 2)
        val big = room(s, "패밀리", max = 4)
        val p = plan(s, policy = """[{"days_before":2,"fee_pct":0}]""")
        open(s, small, p, listOf(70_000, 70_000))
        inventory(s, big, day0); inventory(s, big, day0.plusDays(1), total = 1, sold = 1)
        rate(s, big, p, day0, 90_000); rate(s, big, p, day0.plusDays(1), 90_000)

        val two = catalog.offers(s.property, stay(adults = 2), today)!!.associateBy { it.roomName }
        val three = catalog.offers(s.property, stay(adults = 3), today)!!.associateBy { it.roomName }

        assertEquals(140_000, two.getValue("스탠다드").total)
        assertEquals(2, two.getValue("스탠다드").freeCancelDays)
        assertEquals(Unavailable.SOLD_OUT, two.getValue("패밀리").unavailableReason)
        assertNull(two.getValue("패밀리").total)
        assertEquals(Unavailable.OCCUPANCY, three.getValue("스탠다드").unavailableReason)
    }

    @Test
    fun `detail drops malformed onsite fees and inactive rooms`() {
        val s = property("detail", fees = """[{"label":"바비큐","amount":30000},{"label":"","amount":1},{"label":"x","amount":"a"},3]""")
        room(s, "보이는 방")
        room(s, "숨긴 방", active = false)
        owner.sql("insert into app.property_image (tenant_id, property_id, url, alt, sort_order) values (:t, :p, 'https://img.test/2', '둘', 2), (:t, :p, 'https://img.test/1', '하나', 1)")
            .param("t", s.tenant).param("p", s.property).update()

        val detail = catalog.detail(s.property)!!

        assertEquals(listOf(OnsiteFee("바비큐", 30_000)), detail.onsiteFees)
        assertEquals(listOf("보이는 방"), detail.rooms.map { it.name })
        assertEquals(listOf("하나", "둘"), detail.images.map { it.alt })
    }

    @Test
    fun `the catalog role sees no rates of inactive plans or unlisted stays, even reading the table directly`() {
        val listed = property("rlsListed")
        val withdrawn = plan(listed, active = false)
        open(listed, room(listed), withdrawn, listOf(1, 1))
        val hidden = property("rlsHidden", status = "UNLISTED")
        val hiddenPlan = plan(hidden)
        open(hidden, room(hidden), hiddenPlan, listOf(1, 1))

        val visible = actors.readCatalog {
            jdbc.sql("select count(*) from app.daily_rate where rate_plan_id in (:a, :b)")
                .param("a", withdrawn).param("b", hiddenPlan).query(Long::class.java).single()
        }

        assertEquals(0, visible)
    }

    @Test
    fun `the catalog role cannot read people, bookings or tenant columns`() {
        listOf("select count(*) from app.app_user", "select count(*) from app.booking", "select tenant_id from app.property limit 1")
            .forEach { sql ->
                val e = assertFailsWith<DataAccessException> { actors.readCatalog { jdbc.sql(sql).query().listOfRows() } }
                assertContains(e.message.orEmpty(), "permission denied")
            }
    }

    @Test
    fun `a free-cancellation deadline that has passed is not free cancellation`() {
        val s = property("late")
        val r = room(s)
        val p = plan(s, policy = """[{"days_before":3,"fee_pct":0}]""")
        val soon = StayRequest(today.plusDays(1), today.plusDays(2), 1, 2, 0)
        inventory(s, r, soon.checkIn); rate(s, r, p, soon.checkIn, 50_000)

        val offer = catalog.offers(s.property, soon, today)!!.single()
        val page = catalog.search(StaySearchRequest(region, soon, true, false, StaySort.RECOMMENDED, 1, 20), today)

        assertNull(offer.freeCancelDays)
        assertEquals(0, page.total)
    }

    @Test
    fun `a check-in night with a minimum stay says so instead of sold out`() {
        val s = property("minStayReason")
        val r = room(s)
        val p = plan(s)
        inventory(s, r, day0); rate(s, r, p, day0, 70_000, minStay = 2)

        val offer = catalog.offers(s.property, stay(nights = 1), today)!!.single()

        assertEquals(Unavailable.MIN_STAY, offer.unavailableReason)
        assertEquals(2, offer.minStay)
    }

    @Test
    fun `list filters look at every bookable night, not only the cheapest one`() {
        val s = property("breakfastLater")
        val r = room(s)
        val cheap = plan(s, "특가")
        val withBreakfast = plan(s, "조식", meal = "BREAKFAST")
        val night = today.plusDays(3)
        inventory(s, r, night); rate(s, r, cheap, night, 50_000); rate(s, r, withBreakfast, night, 70_000)

        val all = catalog.list(StayListRequest(region, null, null, 10), today).single()
        val filtered = catalog.list(StayListRequest(region, null, null, 10, breakfast = true), today).single()

        assertEquals(50_000, all.price!!.amount)
        assertEquals(70_000, filtered.price!!.amount)
        assertTrue(filtered.breakfast)
    }

    @Test
    fun `one partner's malformed numbers never fail the page`() {
        val s = property("poison", fees = """[{"label":"x","amount":100000000000000000000},{"label":"ok","amount":1000}]""")
        open(s, room(s), plan(s, policy = """[{"days_before":1e10,"fee_pct":0},{"days_before":-5,"fee_pct":0}]"""), listOf(10_000, 10_000))

        val found = search().items.single()

        assertEquals(listOf(OnsiteFee("ok", 1000)), found.onsiteFees)
        assertEquals(false, found.freeCancel)
    }
}
