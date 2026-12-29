package com.o2otravel.api.auth

import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import org.springframework.beans.factory.annotation.Value
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/** Social providers brokered by the Keycloak customer realm (docs/09 A2-9). The alias doubles as kc_idp_hint. */
val PROVIDERS = setOf("google", "kakao", "naver")

@RestController
class AuthController(@Value("\${o2o.public-base-url}") private val publicBaseUrl: String) {

    /** Starts login: remembers where to return and which provider to skip to, then hands over to Spring's OIDC flow. */
    @GetMapping("/api/auth/login")
    fun login(
        @RequestParam(required = false) provider: String?,
        @RequestParam(required = false) returnTo: String?,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        val next = safeReturnTo(returnTo)
        // The realm has no login form of its own (IdP-only flow), so without a known provider go back to our picker.
        if (provider !in PROVIDERS) {
            response.sendRedirect("$publicBaseUrl/auth?next=${URLEncoder.encode(next, StandardCharsets.UTF_8)}")
            return
        }
        val session = request.getSession(true)
        session.setAttribute(AuthSession.RETURN_TO, next)
        session.setAttribute(AuthSession.IDP_HINT, provider)
        response.sendRedirect("/oauth2/authorization/$REGISTRATION_ID")
    }
}
