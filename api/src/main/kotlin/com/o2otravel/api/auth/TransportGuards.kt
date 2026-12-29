package com.o2otravel.api.auth

import com.o2otravel.api.db.LOOPBACK_HOSTS
import java.net.URI
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component

/**
 * Refuses to start when the session store or the identity provider would be reached in clear text off this machine
 * (docs/09 A2-21). Sessions hold tokens; a plain-HTTP issuer lets anyone on the path swap the signing keys.
 */
@Component
class TransportGuards(
    @Value("\${spring.data.redis.host}") redisHost: String,
    @Value("\${spring.data.redis.ssl.enabled:false}") redisSsl: Boolean,
    @Value("\${spring.data.redis.password:}") redisPassword: String,
    @Value("\${spring.security.oauth2.client.provider.customer.issuer-uri}") issuer: String,
    @Value("\${o2o.public-base-url}") publicBaseUrl: String,
) {
    init {
        requireSecureRedis(redisHost, redisSsl, redisPassword)
        requireHttpsOffLoopback(issuer, "Keycloak issuer")
        requireHttpsOffLoopback(publicBaseUrl, "PUBLIC_BASE_URL")
    }
}

fun requireSecureRedis(host: String, ssl: Boolean, password: String) {
    if (host.lowercase() in LOOPBACK_HOSTS) return
    require(ssl && password.isNotBlank()) { "Session store on a non-local host needs REDIS_SSL=true and REDIS_PASSWORD" }
}

fun requireHttpsOffLoopback(url: String, name: String) {
    val uri = URI(url)
    if (uri.host?.lowercase() in LOOPBACK_HOSTS) return
    require(uri.scheme == "https") { "$name on a non-local host must use https" }
}
