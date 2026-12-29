package com.o2otravel.api.auth

import com.o2otravel.api.ApiResponse
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.security.access.AccessDeniedException
import org.springframework.security.core.Authentication
import org.springframework.security.core.AuthenticationException
import org.springframework.security.oauth2.client.oidc.web.logout.OidcClientInitiatedLogoutSuccessHandler
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestCustomizers
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestResolver
import org.springframework.security.oauth2.core.OAuth2AuthenticationException
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest
import org.springframework.security.web.AuthenticationEntryPoint
import org.springframework.security.web.access.AccessDeniedHandler
import org.springframework.security.web.authentication.AuthenticationFailureHandler
import org.springframework.security.web.authentication.AuthenticationSuccessHandler
import org.springframework.security.web.authentication.logout.LogoutHandler
import org.springframework.security.web.csrf.CsrfException
import tools.jackson.databind.ObjectMapper

/** Session attribute names shared by the login flow. */
object AuthSession {
    const val RETURN_TO = "o2o.auth.returnTo"
    const val IDP_HINT = "o2o.auth.idpHint"
    const val AUTH_AT = "o2o.auth.authenticatedAt"
}

const val REGISTRATION_ID = "customer"
private const val AUTHORIZATION_BASE = "/oauth2/authorization"

/** Adds PKCE (S256) to every request, and kc_idp_hint so Keycloak jumps straight to the chosen social provider. */
class IdpHintAuthorizationRequestResolver(clients: ClientRegistrationRepository) : OAuth2AuthorizationRequestResolver {
    private val delegate = DefaultOAuth2AuthorizationRequestResolver(clients, AUTHORIZATION_BASE).apply {
        setAuthorizationRequestCustomizer(OAuth2AuthorizationRequestCustomizers.withPkce())
    }

    override fun resolve(request: HttpServletRequest): OAuth2AuthorizationRequest? = withHint(request, delegate.resolve(request))

    override fun resolve(request: HttpServletRequest, clientRegistrationId: String): OAuth2AuthorizationRequest? =
        withHint(request, delegate.resolve(request, clientRegistrationId))

    private fun withHint(request: HttpServletRequest, resolved: OAuth2AuthorizationRequest?): OAuth2AuthorizationRequest? {
        val hint = request.getSession(false)?.getAttribute(AuthSession.IDP_HINT) as? String ?: return resolved
        return resolved?.let { OAuth2AuthorizationRequest.from(it).additionalParameters { p -> p["kc_idp_hint"] = hint }.build() }
    }
}

/** After login: start the absolute-lifetime clock and go back to the validated page, on our own public origin. */
class LoginSuccessHandler(private val publicBaseUrl: String) : AuthenticationSuccessHandler {
    override fun onAuthenticationSuccess(request: HttpServletRequest, response: HttpServletResponse, authentication: Authentication) {
        val session = request.getSession(true)
        val returnTo = safeReturnTo(session.getAttribute(AuthSession.RETURN_TO) as? String)
        session.removeAttribute(AuthSession.RETURN_TO)
        session.removeAttribute(AuthSession.IDP_HINT)
        session.setAttribute(AuthSession.AUTH_AT, System.currentTimeMillis())
        response.sendRedirect(publicBaseUrl + returnTo)
    }
}

/** Login failed or was cancelled: back to the login screen with a generic code only. */
class LoginFailureHandler(private val publicBaseUrl: String, private val identities: IdentityRepository) : AuthenticationFailureHandler {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun onAuthenticationFailure(request: HttpServletRequest, response: HttpServletResponse, exception: AuthenticationException) {
        // The code can come from the callback's query string: keep it to a safe token before logging or storing it.
        val code = ((exception as? OAuth2AuthenticationException)?.error?.errorCode ?: "unknown")
            .replace(UNSAFE_CODE_CHARS, "_").take(MAX_REASON)
        // account_unavailable was audited with the precise reason; a callback with no login behind it is not a login attempt
        // and would only let anyone fill the 2-year audit table.
        if (code != ACCOUNT_UNAVAILABLE && code !in NOT_AN_ATTEMPT) {
            runCatching { identities.recordFailure(null, code, RequestInfo.of(request)) }
                .onFailure { log.error("could not write LOGIN_FAILURE audit row", it) }
        }
        log.info("login failed: {}", code)
        val session = request.getSession(false)
        val next = safeReturnTo(session?.getAttribute(AuthSession.RETURN_TO) as? String)
        session?.removeAttribute(AuthSession.IDP_HINT)
        val reason = if (code == "access_denied") "cancelled" else "failed"
        response.sendRedirect("$publicBaseUrl/auth?error=$reason&next=${URLEncoder.encode(next, StandardCharsets.UTF_8)}")
    }

    private companion object {
        const val MAX_REASON = 64
        val UNSAFE_CODE_CHARS = Regex("[^A-Za-z0-9_.-]")
        val NOT_AN_ATTEMPT = setOf("authorization_request_not_found", "invalid_request", LOGIN_UNAVAILABLE)
    }
}

/**
 * Writes the LOGOUT audit row while the authentication is still known (runs before the session is cleared).
 * Never blocks logout: a failed insert must not leave the session alive on a shared computer.
 */
class LogoutAuditHandler(private val identities: IdentityRepository) : LogoutHandler {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun logout(request: HttpServletRequest, response: HttpServletResponse, authentication: Authentication?) {
        val user = authentication?.principal as? CustomerUser ?: return
        runCatching { identities.recordLogout(user.identity, "$REGISTRATION_ID:${user.subject}", RequestInfo.of(request)) }
            .onFailure { log.error("could not write LOGOUT audit row for user {}", user.identity.userId, it) }
    }
}

/** Ends the Keycloak SSO session too: answers with the end_session URL (id_token_hint) for the web to navigate to. */
class JsonLogoutSuccessHandler(
    clients: ClientRegistrationRepository,
    private val publicBaseUrl: String,
    private val json: ObjectMapper,
) : OidcClientInitiatedLogoutSuccessHandler(clients) {
    init {
        setPostLogoutRedirectUri("$publicBaseUrl/")
    }

    override fun onLogoutSuccess(request: HttpServletRequest, response: HttpServletResponse, authentication: Authentication?) {
        val target = determineTargetUrl(request, response, authentication)
        val redirectUrl = if (target.startsWith("/")) publicBaseUrl + target else target
        writeJson(response, HttpStatus.OK, json, ApiResponse.ok(mapOf("redirectUrl" to redirectUrl)))
    }
}

/** API callers get JSON, never a redirect to a login page. */
class JsonAuthenticationEntryPoint(private val json: ObjectMapper) : AuthenticationEntryPoint {
    override fun commence(request: HttpServletRequest, response: HttpServletResponse, authException: AuthenticationException) =
        writeJson(response, HttpStatus.UNAUTHORIZED, json, ApiResponse.fail("UNAUTHENTICATED", "로그인이 필요해요."))
}

class JsonAccessDeniedHandler(private val json: ObjectMapper) : AccessDeniedHandler {
    override fun handle(request: HttpServletRequest, response: HttpServletResponse, accessDeniedException: AccessDeniedException) {
        val body = if (accessDeniedException is CsrfException) {
            ApiResponse.fail("CSRF_INVALID", "보안 토큰이 없거나 만료됐어요. 새로고침 후 다시 시도해 주세요.")
        } else {
            ApiResponse.fail("FORBIDDEN", "권한이 없어요.")
        }
        writeJson(response, HttpStatus.FORBIDDEN, json, body)
    }
}

fun writeJson(response: HttpServletResponse, status: HttpStatus, json: ObjectMapper, body: Any) {
    response.status = status.value()
    response.contentType = MediaType.APPLICATION_JSON_VALUE
    response.characterEncoding = StandardCharsets.UTF_8.name()
    json.writeValue(response.outputStream, body)
}
