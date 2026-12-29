package com.o2otravel.api.auth

import com.o2otravel.api.TestcontainersConfiguration
import com.o2otravel.api.db.Actor
import com.o2otravel.api.db.ActorTransactions
import com.o2otravel.api.db.DbRole
import com.o2otravel.api.member.ConsentDecision
import com.o2otravel.api.member.ConsentStatus
import com.o2otravel.api.member.ConsentRepository
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import org.junit.jupiter.api.condition.EnabledIf
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.dao.DataAccessException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.testcontainers.postgresql.PostgreSQLContainer

/** Login-time identity resolution and consent evidence against the real V9 grants and RLS policies. */
@Import(TestcontainersConfiguration::class)
@SpringBootTest
@EnabledIf(
    "com.o2otravel.api.TestcontainersConfiguration#dbAvailable",
    disabledReason = "AUTH DB RULES NOT VERIFIED: needs Docker and the private db/ folder",
)
class AuthIdentityTest @Autowired constructor(
    private val identities: IdentityRepository,
    private val consents: ConsentRepository,
    private val actors: ActorTransactions,
    private val jdbc: JdbcClient,
    pg: PostgreSQLContainer,
) {
    // Superuser connection for fixtures and assertions only (bypasses RLS).
    private val owner = JdbcClient.create(DriverManagerDataSource(TestcontainersConfiguration.o2oUrl(pg), pg.username, pg.password))
    private val info = RequestInfo("203.0.113.7", "test-agent", "req-1")

    private fun subject() = "customer:${UUID.randomUUID()}"

    private fun customer(identity: AppIdentity) = Actor(DbRole.CUSTOMER, identity.userId)

    private fun events(subject: String, type: String): Long = owner.sql(
        "select count(*) from audit.auth_event_log where idp_subject = :s and event_type = :t",
    ).param("s", subject).param("t", type).query(Long::class.java).single()

    @Test
    fun `first login registers an active customer, later logins find the same one`() {
        val subject = subject()

        val first = identities.resolveCustomer(subject, info)
        val second = identities.resolveCustomer(subject, info)

        assertEquals(first, second)
        assertEquals(UserType.CUSTOMER, first.userType)
        assertEquals(2, events(subject, "LOGIN_SUCCESS"))
        val touched = owner.sql("select last_login_at is not null from app.app_user where id = :id")
            .param("id", first.userId).query(Boolean::class.java).single()
        assertTrue(touched)
    }

    @Test
    fun `partner and locked accounts are refused and audited`() {
        val tenant = owner.sql(
            "insert into app.tenant (legal_name, display_name, business_reg_no, commission_rate_bp) values ('t', 't', :r, 1500) returning id",
        ).param("r", (1_000_000_000L + (Math.random() * 8_999_999_999L).toLong()).toString()).query(UUID::class.java).single()
        val partner = subject()
        owner.sql("insert into app.app_user (idp_subject, user_type, tenant_id) values (:s, 'PARTNER', :t)")
            .param("s", partner).param("t", tenant).update()
        val locked = subject()
        owner.sql("insert into app.app_user (idp_subject, user_type, status) values (:s, 'CUSTOMER', 'LOCKED')").param("s", locked).update()

        assertEquals("NOT_CUSTOMER", assertFailsWith<AccountUnavailableException> { identities.resolveCustomer(partner, info) }.reason)
        assertEquals("STATUS_LOCKED", assertFailsWith<AccountUnavailableException> { identities.resolveCustomer(locked, info) }.reason)
        assertEquals(1, events(partner, "LOGIN_FAILURE"))
        assertEquals(1, events(locked, "LOGIN_FAILURE"))
    }

    @Test
    fun `the auth role cannot read PII or create non-customer rows`() {
        val pii = assertFailsWith<DataAccessException> {
            actors.runAsAuthResolver { jdbc.sql("select email_masked from app.app_user limit 1").query().listOfRows() }
        }
        assertContains(pii.message.orEmpty(), "permission denied")

        val platform = assertFailsWith<DataAccessException> {
            actors.runAsAuthResolver {
                jdbc.sql("insert into app.app_user (id, idp_subject, user_type) values (:id, :s, 'PLATFORM')")
                    .param("id", UUID.randomUUID()).param("s", subject()).update()
            }
        }
        assertContains(platform.message.orEmpty(), "row-level security")
    }

    @Test
    fun `logout is audited`() {
        val subject = subject()
        val identity = identities.resolveCustomer(subject, info)

        identities.recordLogout(identity, subject, info)

        assertEquals(1, events(subject, "LOGOUT"))
    }

    @Test
    fun `a forged non-IP client address is still audited, as the unknown address`() {
        val subject = subject()

        identities.resolveCustomer(subject, RequestInfo.of(org.springframework.mock.web.MockHttpServletRequest().apply { remoteAddr = "junk'; --" }))

        val ip = owner.sql("select host(client_ip) from audit.auth_event_log where idp_subject = :s").param("s", subject)
            .query(String::class.java).single()
        assertEquals(UNKNOWN_IP, ip)
    }

    @Test
    fun `onboarding stays required until both required consents are agreed`() {
        val actor = customer(identities.resolveCustomer(subject(), info))
        assertTrue(consents.onboardingRequired(actor))

        consents.record(actor, ConsentDecision(ageOver14 = true, terms = true, privacy = true, marketingEmail = false, marketingSms = true), info.clientIp)

        assertFalse(consents.onboardingRequired(actor))
        assertEquals(5, consentRows(actor))
    }

    @Test
    fun `a resubmit adds rows only for decisions that changed`() {
        val actor = customer(identities.resolveCustomer(subject(), info))
        val first = ConsentDecision(ageOver14 = true, terms = true, privacy = true, marketingEmail = true, marketingSms = false)
        consents.record(actor, first, info.clientIp)

        consents.record(actor, first, info.clientIp)
        assertEquals(5, consentRows(actor))

        consents.record(actor, first.copy(marketingEmail = false), info.clientIp)
        assertEquals(6, consentRows(actor))
        assertFalse(consents.onboardingRequired(actor))
    }

    @Test
    fun `marketing settings are read back and changed without touching required consents`() {
        val actor = customer(identities.resolveCustomer(subject(), info))
        consents.record(actor, ConsentDecision(ageOver14 = true, terms = true, privacy = true, marketingEmail = true, marketingSms = false), info.clientIp)
        assertEquals(ConsentStatus(onboardingRequired = false, marketingEmail = true, marketingSms = false), consents.status(actor))

        consents.recordMarketing(actor, email = false, sms = true, clientIp = info.clientIp)

        assertEquals(ConsentStatus(onboardingRequired = false, marketingEmail = false, marketingSms = true), consents.status(actor))
        assertEquals(7, consentRows(actor))
    }

    @Test
    fun `withdrawing a required consent makes onboarding required again`() {
        val actor = customer(identities.resolveCustomer(subject(), info))
        val all = ConsentDecision(ageOver14 = true, terms = true, privacy = true, marketingEmail = false, marketingSms = false)
        consents.record(actor, all, info.clientIp)

        consents.record(actor, all.copy(privacy = false), info.clientIp)

        assertTrue(consents.onboardingRequired(actor))
    }

    private fun consentRows(actor: Actor): Long = owner.sql("select count(*) from app.consent_record where user_id = :u")
        .param("u", actor.userId).query(Long::class.java).single()

    @Test
    fun `a customer cannot see another customer's consents`() {
        val alice = customer(identities.resolveCustomer(subject(), info))
        val bob = customer(identities.resolveCustomer(subject(), info))
        consents.record(alice, ConsentDecision(ageOver14 = true, terms = true, privacy = true, marketingEmail = false, marketingSms = false), info.clientIp)

        val seenByBob = actors.run(bob) {
            jdbc.sql("select count(*) from app.consent_record where user_id = :u").param("u", alice.userId).query(Long::class.java).single()
        }
        assertEquals(0, seenByBob)
        assertTrue(consents.onboardingRequired(bob))
    }
}
