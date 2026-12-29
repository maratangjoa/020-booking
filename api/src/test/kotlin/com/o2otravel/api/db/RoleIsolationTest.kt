package com.o2otravel.api.db

import com.o2otravel.api.TestcontainersConfiguration
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import org.junit.jupiter.api.condition.EnabledIf
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.dao.DataAccessException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.testcontainers.postgresql.PostgreSQLContainer

/** The DB-enforced rules from V8, exercised through the same ActorTransactions the API uses. */
@Import(TestcontainersConfiguration::class)
@SpringBootTest
@EnabledIf(
    "com.o2otravel.api.TestcontainersConfiguration#dbAvailable",
    disabledReason = "RLS NOT VERIFIED: needs Docker and the private db/ folder",
)
class RoleIsolationTest @Autowired constructor(
    private val actors: ActorTransactions,
    private val jdbc: JdbcClient,
    pg: PostgreSQLContainer,
) {
    // Superuser connection for test fixtures only (bypasses RLS).
    private val owner = JdbcClient.create(DriverManagerDataSource(TestcontainersConfiguration.o2oUrl(pg), pg.username, pg.password))

    private fun newCustomer(): UUID = owner.sql("insert into app.app_user (idp_subject, user_type) values (:s, 'CUSTOMER') returning id")
        .param("s", "test-${UUID.randomUUID()}").query(UUID::class.java).single()

    private fun newPlatformUser(): UUID = owner.sql("insert into app.app_user (idp_subject, user_type) values (:s, 'PLATFORM') returning id")
        .param("s", "test-${UUID.randomUUID()}").query(UUID::class.java).single()

    private fun newTenant(): UUID = owner.sql(
        "insert into app.tenant (legal_name, display_name, business_reg_no, commission_rate_bp) values ('테스트', '테스트', :reg, 1500) returning id",
    ).param("reg", (1_000_000_000L + (Math.random() * 8_999_999_999L).toLong()).toString()).query(UUID::class.java).single()

    private fun newPartner(tenant: UUID): UUID = owner.sql(
        "insert into app.app_user (idp_subject, user_type, tenant_id) values (:s, 'PARTNER', :t) returning id",
    ).param("s", "test-${UUID.randomUUID()}").param("t", tenant).query(UUID::class.java).single()

    private fun bookingNo() = UUID.randomUUID().toString().replace("-", "").take(10).uppercase()

    private fun insertBooking(customer: UUID) = jdbc.sql(
        "insert into app.booking (booking_no, customer_user_id, idempotency_key) values (:no, :c, :k)",
    ).param("no", bookingNo()).param("c", customer).param("k", UUID.randomUUID().toString()).update()

    private fun countBookings(): Long = jdbc.sql("select count(*) from app.booking").query(Long::class.java).single()

    @Test
    fun `query without an actor context is denied`() {
        val e = assertFailsWith<DataAccessException> { countBookings() }
        assertContains(e.message.orEmpty(), "permission denied")
    }

    @Test
    fun `actor context ends with its transaction`() {
        actors.run(Actor(DbRole.CUSTOMER, newCustomer())) { countBookings() }

        val e = assertFailsWith<DataAccessException> { countBookings() }
        assertContains(e.message.orEmpty(), "permission denied")
    }

    @Test
    fun `customer creates and sees only their own booking`() {
        val a = newCustomer()
        val b = newCustomer()
        owner.sql("insert into app.booking (booking_no, customer_user_id, idempotency_key) values (:no, :c, 'k')")
            .param("no", bookingNo()).param("c", b).update()

        val visible = actors.run(Actor(DbRole.CUSTOMER, a)) {
            insertBooking(a)
            countBookings()
        }

        assertEquals(1, visible)
    }

    @Test
    fun `customer cannot set the booking amount`() {
        val a = newCustomer()
        val e = assertFailsWith<DataAccessException> {
            actors.run(Actor(DbRole.CUSTOMER, a)) {
                jdbc.sql("insert into app.booking (booking_no, customer_user_id, idempotency_key, total_amount) values (:no, :c, 'k', 1)")
                    .param("no", bookingNo()).param("c", a).update()
            }
        }
        assertContains(e.message.orEmpty(), "permission denied")
    }

    @Test
    fun `customer cannot book in another user's name`() {
        val a = newCustomer()
        val b = newCustomer()
        val e = assertFailsWith<DataAccessException> { actors.run(Actor(DbRole.CUSTOMER, a)) { insertBooking(b) } }
        assertContains(e.message.orEmpty(), "row-level security")
    }

    @Test
    fun `admin cannot grant PLATFORM_ADMIN to themselves but can grant CS to others`() {
        val admin = newPlatformUser()
        val other = newCustomer()
        fun grant(target: UUID, role: String) = actors.run(Actor(DbRole.ADMIN, admin)) {
            jdbc.sql("select set_config('app.grant_reason', 'test', true)").query().singleValue()
            jdbc.sql("insert into app.user_role (user_id, role, granted_by) values (:u, :r, :by)")
                .param("u", target).param("r", role).param("by", admin).update()
        }

        val e = assertFailsWith<DataAccessException> { grant(admin, "PLATFORM_ADMIN") }
        assertContains(e.message.orEmpty(), "admin_grant_limits")
        assertEquals(1, grant(other, "PLATFORM_CS"))
    }

    @Test
    fun `partner cannot register an active verified payout account but can register an inactive one`() {
        val tenant = newTenant()
        val partner = newPartner(tenant)
        fun register(extraColumns: String, extraValues: String) = actors.run(Actor(DbRole.PARTNER, partner, tenant)) {
            jdbc.sql(
                """insert into app.partner_payout_account
                   (tenant_id, bank_code, account_no_enc, account_no_masked, holder_name_enc, holder_name_masked$extraColumns)
                   values (:t, '004', '\x00'::bytea, '***-1234', '\x00'::bytea, '홍*동'$extraValues)""",
            ).param("t", tenant).update()
        }

        val e = assertFailsWith<DataAccessException> { register(", status, verified_at", ", 'ACTIVE', now()") }
        assertContains(e.message.orEmpty(), "permission denied")
        assertEquals(1, register("", ""))
    }
}
