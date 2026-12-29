package com.o2otravel.api.auth

import org.springframework.test.web.servlet.put
import com.o2otravel.api.member.ConsentStatus
import com.o2otravel.api.TestAuthConfiguration
import com.o2otravel.api.db.Actor
import com.o2otravel.api.db.DbRole
import com.o2otravel.api.member.ConsentRepository
import jakarta.servlet.http.Cookie
import java.time.Instant
import java.util.Base64
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import java.security.MessageDigest
import org.mockito.BDDMockito.given
import org.mockito.BDDMockito.willThrow
import org.mockito.Mockito.verify
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest
import org.springframework.web.util.UriComponentsBuilder
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.context.SecurityContextImpl
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken
import org.springframework.security.oauth2.core.oidc.OidcIdToken
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.web.context.HttpSessionSecurityContextRepository
import org.springframework.session.MapSessionRepository
import org.springframework.test.context.bean.override.mockito.MockitoBean
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post

/** The login wiring without Keycloak, Valkey or a database: real filter chain, real session cookie, fake stores. */
@SpringBootTest(
    properties = [
        "spring.flyway.enabled=false",
        "management.health.db.enabled=false",
        "management.health.redis.enabled=false",
        "spring.datasource.url=jdbc:postgresql://127.0.0.1:1/none",
    ],
)
@AutoConfigureMockMvc
@Import(TestAuthConfiguration::class)
class AuthWebTest @Autowired constructor(private val mvc: MockMvc, private val sessions: MapSessionRepository) {

    @MockitoBean
    lateinit var identities: IdentityRepository

    @MockitoBean
    lateinit var consents: ConsentRepository

    @Test
    fun `api without a session answers 401 JSON, not a redirect`() {
        mvc.get("/api/me").andExpect {
            status { isUnauthorized() }
            jsonPath("$.success") { value(false) }
            jsonPath("$.error.code") { value("UNAUTHENTICATED") }
        }
    }

    @Test
    fun `login start remembers a safe returnTo and sends Keycloak a PKCE request with the provider hint`() {
        val start = mvc.get("/api/auth/login") {
            param("provider", "kakao")
            param("returnTo", "/my")
        }.andExpect {
            status { is3xxRedirection() }
            redirectedUrl("/oauth2/authorization/customer")
        }.andReturn()
        val cookie = checkNotNull(start.response.getCookie(SESSION_COOKIE)) { "session cookie not set" }
        assertTrue(cookie.isHttpOnly && cookie.secure, "session cookie must be HttpOnly and Secure")
        assertEquals("/my", session(cookie).getAttribute<String>(AuthSession.RETURN_TO))

        val location = mvc.get("/oauth2/authorization/customer") { cookie(cookie) }
            .andExpect { status { is3xxRedirection() } }.andReturn().response.redirectedUrl.orEmpty()

        assertTrue(location.startsWith("${TestAuthConfiguration.ISSUER}/protocol/openid-connect/auth?"), location)
        listOf("kc_idp_hint=kakao", "code_challenge_method=S256", "state=", "nonce=")
            .forEach { assertTrue(location.contains(it), "missing $it in $location") }
        // The challenge must be S256(verifier) for the verifier kept server-side, or Keycloak rejects the code exchange.
        val stored = checkNotNull(session(cookie).getAttribute<OAuth2AuthorizationRequest>(AUTHORIZATION_REQUEST_ATTR))
        val verifier = stored.attributes["code_verifier"] as String
        val challenge = UriComponentsBuilder.fromUriString(location).build().queryParams.getFirst("code_challenge")
        val expected = Base64.getUrlEncoder().withoutPadding()
            .encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII)))
        assertEquals(expected, challenge)
    }

    @Test
    fun `unsafe returnTo is replaced by the home page`() {
        val cookie = checkNotNull(
            mvc.get("/api/auth/login") {
                param("provider", "google")
                param("returnTo", "//evil.example")
            }.andReturn().response.getCookie(SESSION_COOKIE),
        )

        assertEquals("/", session(cookie).getAttribute<String>(AuthSession.RETURN_TO))
    }

    @Test
    fun `unknown provider goes back to our own provider picker without a session`() {
        val response = mvc.get("/api/auth/login") {
            param("provider", "evil")
            param("returnTo", "/my")
        }.andExpect { status { is3xxRedirection() } }.andReturn().response

        assertEquals("http://localhost:3000/auth?next=%2Fmy", response.redirectedUrl)
        // Other tests' csrf() post-processor can leave a CSRF-only session behind, so check what matters: no login state.
        response.getCookie(SESSION_COOKIE)?.let {
            val s = session(it)
            assertNull(s.getAttribute<String>(AuthSession.RETURN_TO))
            assertNull(s.getAttribute<String>(AuthSession.IDP_HINT))
        }
    }

    @Test
    fun `signed-in customer gets a masked profile`() {
        given(consents.status(ACTOR)).willReturn(ConsentStatus(onboardingRequired = true, marketingEmail = true, marketingSms = false))

        mvc.get("/api/me") { cookie(signedInCookie()) }.andExpect {
            status { isOk() }
            jsonPath("$.success") { value(true) }
            jsonPath("$.data.userId") { value(USER_ID.toString()) }
            jsonPath("$.data.displayName") { value("홍길동") }
            jsonPath("$.data.emailMasked") { value("ho**********@example.com") }
            jsonPath("$.data.provider") { value("google") }
            jsonPath("$.data.onboardingRequired") { value(true) }
            jsonPath("$.data.marketingEmail") { value(true) }
            jsonPath("$.data.marketingSms") { value(false) }
        }
    }

    @Test
    fun `marketing settings change only the optional consents`() {
        given(consents.status(ACTOR)).willReturn(ConsentStatus(onboardingRequired = false, marketingEmail = false, marketingSms = true))

        mvc.put("/api/me/marketing") {
            cookie(signedInCookie())
            with(csrf())
            contentType = MediaType.APPLICATION_JSON
            content = """{"email":false,"sms":true}"""
        }.andExpect {
            status { isOk() }
            jsonPath("$.data.marketingSms") { value(true) }
        }
        verify(consents).recordMarketing(ACTOR, false, true, "127.0.0.1")
    }

    @Test
    fun `a database outage is a 503 in the envelope, with no SQL text`() {
        given(consents.status(ACTOR)).willThrow(org.springframework.dao.DataAccessResourceFailureException("connection refused to db:5432"))

        mvc.get("/api/me") { cookie(signedInCookie()) }.andExpect {
            status { isServiceUnavailable() }
            jsonPath("$.success") { value(false) }
            jsonPath("$.error.code") { value("SERVICE_UNAVAILABLE") }
            content { string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("5432"))) }
        }
    }

    @Test
    fun `state-changing requests need the CSRF token`() {
        val cookie = signedInCookie()
        mvc.post("/api/auth/logout") { cookie(cookie) }.andExpect {
            status { isForbidden() }
            jsonPath("$.error.code") { value("CSRF_INVALID") }
        }
        mvc.post("/api/me/consents") {
            cookie(cookie)
            contentType = MediaType.APPLICATION_JSON
            content = """{"terms":true,"privacy":true}"""
        }.andExpect { status { isForbidden() } }
    }

    @Test
    fun `required consents must be true`() {
        mvc.post("/api/me/consents") {
            cookie(signedInCookie())
            with(csrf())
            contentType = MediaType.APPLICATION_JSON
            content = """{"ageOver14":true,"terms":true,"privacy":false}"""
        }.andExpect {
            status { isBadRequest() }
            jsonPath("$.error.code") { value("VALIDATION_FAILED") }
        }
        mvc.post("/api/me/consents") {
            cookie(signedInCookie())
            with(csrf())
            contentType = MediaType.APPLICATION_JSON
            content = """{"ageOver14":false,"terms":true,"privacy":true}"""
        }.andExpect {
            status { isBadRequest() }
            jsonPath("$.error.message") { value("만 14세 이상만 가입할 수 있어요.") }
        }
    }

    @Test
    fun `logout still ends the session when the audit insert fails`() {
        willThrow(IllegalStateException("db down")).given(identities).recordLogout(IDENTITY, "customer:kc-sub-1", RequestInfo("127.0.0.1", null, null))
        val cookie = signedInCookie()

        mvc.post("/api/auth/logout") {
            cookie(cookie)
            with(csrf())
        }.andExpect { status { isOk() } }

        assertNull(sessions.findById(decode(cookie)))
    }

    @Test
    fun `the CSRF cookie is Secure from config, not from the request`() {
        val xsrf = checkNotNull(mvc.get("/api/me").andReturn().response.getCookie("XSRF-TOKEN"))

        assertTrue(xsrf.secure, "XSRF-TOKEN must be Secure when o2o.session.cookie-secure=true")
    }

    @Test
    fun `the session principal survives JDK serialization, as Spring Session stores it in Valkey`() {
        val user = customerUser()
        val bytes = java.io.ByteArrayOutputStream().also { java.io.ObjectOutputStream(it).use { o -> o.writeObject(user) } }.toByteArray()

        val back = java.io.ObjectInputStream(bytes.inputStream()).use { it.readObject() } as CustomerUser

        assertEquals(IDENTITY, back.identity)
        assertEquals("kc-sub-1", back.subject)
    }

    @Test
    fun `logout audits, ends the session and returns the Keycloak end-session URL`() {
        val cookie = signedInCookie()

        val body = mvc.post("/api/auth/logout") {
            cookie(cookie)
            with(csrf())
        }.andExpect {
            status { isOk() }
            jsonPath("$.success") { value(true) }
        }.andReturn().response.contentAsString

        assertTrue(body.contains(TestAuthConfiguration.END_SESSION), body)
        assertTrue(body.contains("id_token_hint=$ID_TOKEN"), body)
        assertTrue(body.contains("post_logout_redirect_uri=http://localhost:3000/"), body)
        verify(identities).recordLogout(IDENTITY, "customer:kc-sub-1", RequestInfo("127.0.0.1", null, null))
        assertNull(sessions.findById(decode(cookie)))
        mvc.get("/api/me") { cookie(cookie) }.andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `session older than the absolute lifetime is destroyed even while in use`() {
        val stale = signedInCookie(authenticatedAt = Instant.now().minusSeconds(STALE_SECONDS))

        mvc.get("/api/me") { cookie(stale) }.andExpect { status { isUnauthorized() } }
        assertNull(sessions.findById(decode(stale)))
    }

    @Test
    fun `booking endpoints need a session, the CSRF token and a valid Idempotency-Key`() {
        val body = "{}"
        mvc.post("/api/bookings") { with(csrf()); contentType = MediaType.APPLICATION_JSON; content = body }
            .andExpect { status { isUnauthorized() } }
        mvc.post("/api/bookings") { cookie(signedInCookie()); contentType = MediaType.APPLICATION_JSON; content = body }
            .andExpect { status { isForbidden() }; jsonPath("$.error.code") { value("CSRF_INVALID") } }
        mvc.post("/api/bookings") { cookie(signedInCookie()); with(csrf()); contentType = MediaType.APPLICATION_JSON; content = body }
            .andExpect { status { isBadRequest() }; jsonPath("$.error.code") { value("VALIDATION_FAILED") } }
        mvc.post("/api/bookings") {
            cookie(signedInCookie()); with(csrf()); header("Idempotency-Key", "short")
            contentType = MediaType.APPLICATION_JSON; content = body
        }.andExpect { status { isBadRequest() } }
    }

    @Test
    fun `a customer who has not finished onboarding cannot book`() {
        given(consents.onboardingRequired(ACTOR)).willReturn(true)

        mvc.post("/api/bookings") {
            cookie(signedInCookie()); with(csrf()); header("Idempotency-Key", "k".repeat(32))
            contentType = MediaType.APPLICATION_JSON; content = "{}"
        }.andExpect { status { isForbidden() }; jsonPath("$.error.code") { value("ONBOARDING_REQUIRED") } }
    }

    @Test
    fun `a malformed booking number is a 404, not a validation hint`() {
        mvc.get("/api/bookings/not-a-number") { cookie(signedInCookie()) }.andExpect { status { isNotFound() } }
        mvc.post("/api/bookings/abc/payment/confirm") {
            cookie(signedInCookie()); with(csrf())
            contentType = MediaType.APPLICATION_JSON; content = """{"paymentKey":"p","orderId":"o","amount":1}"""
        }.andExpect { status { isNotFound() } }
    }

    private fun customerUser(): CustomerUser {
        val now = Instant.now()
        val idToken = OidcIdToken(
            ID_TOKEN, now, now.plusSeconds(300),
            mapOf("sub" to "kc-sub-1", "name" to "홍길동", "email" to "hong.gildong@example.com", "identity_provider" to "google"),
        )
        return CustomerUser(IDENTITY, DefaultOidcUser(listOf(SimpleGrantedAuthority("OIDC_USER")), idToken, "sub"))
    }

    private fun signedInCookie(authenticatedAt: Instant = Instant.now()): Cookie {
        val user = customerUser()
        val session = sessions.createSession().apply {
            setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                SecurityContextImpl(OAuth2AuthenticationToken(user, user.authorities, "customer")),
            )
            setAttribute(AuthSession.AUTH_AT, authenticatedAt.toEpochMilli())
        }
        sessions.save(session)
        return Cookie(SESSION_COOKIE, Base64.getEncoder().encodeToString(session.id.toByteArray()))
    }

    private fun session(cookie: Cookie) = checkNotNull(sessions.findById(decode(cookie))) { "no session for cookie" }

    private fun decode(cookie: Cookie) = String(Base64.getDecoder().decode(cookie.value))

    private companion object {
        const val ID_TOKEN = "test-id-token"
        const val STALE_SECONDS = 13L * 3600
        const val AUTHORIZATION_REQUEST_ATTR =
            "org.springframework.security.oauth2.client.web.HttpSessionOAuth2AuthorizationRequestRepository.AUTHORIZATION_REQUEST"
        val USER_ID: UUID = UUID.fromString("00000000-0000-0000-0000-00000000c0de")
        val IDENTITY = AppIdentity(USER_ID, UserType.CUSTOMER, null)
        val ACTOR = Actor(DbRole.CUSTOMER, USER_ID)
    }
}
