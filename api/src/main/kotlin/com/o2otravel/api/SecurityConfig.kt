package com.o2otravel.api

import com.o2otravel.api.auth.CustomerOidcUserService
import com.o2otravel.api.auth.IdentityRepository
import com.o2otravel.api.auth.IdpHintAuthorizationRequestResolver
import com.o2otravel.api.auth.JsonAccessDeniedHandler
import com.o2otravel.api.auth.JsonAuthenticationEntryPoint
import com.o2otravel.api.auth.JsonLogoutSuccessHandler
import com.o2otravel.api.auth.LoginFailureHandler
import com.o2otravel.api.auth.LoginSuccessHandler
import com.o2otravel.api.auth.LogoutAuditHandler
import com.o2otravel.api.auth.SessionLifetimeFilter
import java.time.Duration
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpMethod
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository
import org.springframework.security.oauth2.client.web.HttpSessionOAuth2AuthorizedClientRepository
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository
import org.springframework.security.web.SecurityFilterChain
import org.springframework.security.web.context.SecurityContextHolderFilter
import org.springframework.security.web.csrf.CookieCsrfTokenRepository
import org.springframework.security.web.savedrequest.NullRequestCache
import tools.jackson.databind.ObjectMapper

/** Customer login as a BFF (docs/09): Spring is the OIDC client, the browser only holds the session cookie. */
@Configuration
class SecurityConfig(
    @Value("\${o2o.public-base-url}") private val publicBaseUrl: String,
    @Value("\${o2o.session.max-lifetime}") private val maxLifetime: Duration,
    @Value("\${o2o.session.cookie-secure}") private val cookieSecure: Boolean,
) {

    /** Access and refresh tokens live in the server session (Valkey) and die with it; the default keeps them in JVM memory. */
    @Bean
    fun authorizedClients(): OAuth2AuthorizedClientRepository = HttpSessionOAuth2AuthorizedClientRepository()

    @Bean
    fun securityFilterChain(
        http: HttpSecurity,
        clients: ClientRegistrationRepository,
        oidcUsers: CustomerOidcUserService,
        identities: IdentityRepository,
        json: ObjectMapper,
    ): SecurityFilterChain = http
        .authorizeHttpRequests {
            it.requestMatchers("/actuator/health", "/api/auth/login").permitAll()
            // Public stay search and detail: read-only, served under the catalog-only DB role (docs/10 A2-2).
            it.requestMatchers(HttpMethod.GET, "/api/stays", "/api/stays/**").permitAll()
            it.anyRequest().authenticated()
        }
        .oauth2Login {
            // The login screen lives in the web app; this also stops Spring generating its own page.
            it.loginPage("/auth")
            it.authorizationEndpoint { e -> e.authorizationRequestResolver(IdpHintAuthorizationRequestResolver(clients)) }
            it.userInfoEndpoint { u -> u.oidcUserService(oidcUsers) }
            it.successHandler(LoginSuccessHandler(publicBaseUrl))
            it.failureHandler(LoginFailureHandler(publicBaseUrl, identities))
        }
        .logout {
            it.logoutUrl("/api/auth/logout")
            it.addLogoutHandler(LogoutAuditHandler(identities))
            it.logoutSuccessHandler(JsonLogoutSuccessHandler(clients, publicBaseUrl, json))
        }
        // XSRF-TOKEN cookie, echoed by the web app in X-XSRF-TOKEN on every non-GET request.
        .csrf {
            it.spa()
            // Secure from config, not from the request (which depends on the proxy sending X-Forwarded-Proto).
            it.csrfTokenRepository(
                CookieCsrfTokenRepository.withHttpOnlyFalse().apply {
                    setCookieCustomizer { c -> c.secure(cookieSecure).sameSite("Lax").path("/") }
                },
            )
        }
        // APIs answer 401; they never park a request to replay after login.
        .requestCache { it.requestCache(NullRequestCache()) }
        .exceptionHandling {
            it.authenticationEntryPoint(JsonAuthenticationEntryPoint(json))
            it.accessDeniedHandler(JsonAccessDeniedHandler(json))
        }
        .addFilterBefore(SessionLifetimeFilter(maxLifetime), SecurityContextHolderFilter::class.java)
        .httpBasic { it.disable() }
        .formLogin { it.disable() }
        .build()
}
