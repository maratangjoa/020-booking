package com.o2otravel.api.auth

import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.session.web.http.CookieSerializer
import org.springframework.session.web.http.DefaultCookieSerializer

const val SESSION_COOKIE = "O2O_SID"

/**
 * The session cookie, stated in code: Spring Session does not pick up server.servlet.session.cookie.* in every setup
 * (seen in tests: it fell back to a plain `SESSION` cookie without HttpOnly or Secure).
 */
@Configuration
class SessionConfig {

    @Bean
    fun cookieSerializer(@Value("\${o2o.session.cookie-secure}") secure: Boolean): CookieSerializer = DefaultCookieSerializer().apply {
        setCookieName(SESSION_COOKIE)
        setUseHttpOnlyCookie(true)
        setUseSecureCookie(secure)
        // Lax, not Strict: the redirect back from Keycloak is a cross-site navigation that must carry the cookie (docs/09 A2-6).
        setSameSite("Lax")
        setCookiePath("/")
    }
}
