package com.o2otravel.api

import java.util.concurrent.ConcurrentHashMap
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.security.oauth2.client.registration.ClientRegistration
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.session.MapSessionRepository
import org.springframework.session.Session
import org.springframework.session.config.annotation.web.http.EnableSpringHttpSession

/**
 * Stands in for Keycloak and Valkey in tests: a fixed client registration (no discovery call at startup)
 * and an in-memory session store behind the same Spring Session filter and cookie settings.
 */
@TestConfiguration(proxyBeanMethods = false)
@EnableSpringHttpSession
class TestAuthConfiguration {

    @Bean
    fun clientRegistrations() = InMemoryClientRegistrationRepository(CUSTOMER_REGISTRATION)

    @Bean
    fun sessionRepository() = MapSessionRepository(ConcurrentHashMap<String, Session>())

    companion object {
        const val ISSUER = "http://localhost:8180/realms/customer"
        const val END_SESSION = "$ISSUER/protocol/openid-connect/logout"

        val CUSTOMER_REGISTRATION: ClientRegistration = ClientRegistration.withRegistrationId("customer")
            .clientId("o2o-bff").clientSecret("test-secret")
            .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
            .redirectUri("http://localhost:3000/login/oauth2/code/{registrationId}")
            .scope("openid", "email", "profile")
            .authorizationUri("$ISSUER/protocol/openid-connect/auth")
            .tokenUri("$ISSUER/protocol/openid-connect/token")
            .jwkSetUri("$ISSUER/protocol/openid-connect/certs")
            .userInfoUri("$ISSUER/protocol/openid-connect/userinfo")
            .userNameAttributeName("sub")
            .issuerUri(ISSUER)
            .providerConfigurationMetadata(mapOf("end_session_endpoint" to END_SESSION))
            .build()
    }
}
