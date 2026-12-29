package com.o2otravel.api.auth

import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import java.time.Clock
import java.time.Duration
import org.springframework.web.filter.OncePerRequestFilter

/**
 * Absolute session lifetime (docs/09 A2-7). The idle timeout alone lets an active stolen cookie live forever,
 * so a session older than [maxLifetime] since login is destroyed before the security context is loaded.
 */
class SessionLifetimeFilter(private val maxLifetime: Duration, private val clock: Clock = Clock.systemUTC()) : OncePerRequestFilter() {

    override fun doFilterInternal(request: HttpServletRequest, response: HttpServletResponse, chain: FilterChain) {
        val session = request.getSession(false)
        val authAt = session?.getAttribute(AuthSession.AUTH_AT) as? Long
        if (authAt != null && clock.millis() - authAt > maxLifetime.toMillis()) session.invalidate()
        chain.doFilter(request, response)
    }
}
