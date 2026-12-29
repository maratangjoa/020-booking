package com.o2otravel.api.db

import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component

/** Refuses to start when a non-local database connection would not verify the server certificate and hostname. */
@Component
class DbTlsGuard(
    @Value("\${spring.datasource.url}") appUrl: String,
    @Value("\${spring.flyway.url}") flywayUrl: String,
) {
    init {
        requireVerifiedTls(appUrl)
        requireVerifiedTls(flywayUrl)
    }
}

private val LOOPBACK_HOSTS = setOf("localhost", "127.0.0.1", "[::1]")

/** Loopback is exempt; anything else needs sslmode=verify-full and a pinned root CA (sslrootcert). */
fun requireVerifiedTls(jdbcUrl: String) {
    val authority = jdbcUrl.removePrefix("jdbc:postgresql://").substringBefore('/').substringBefore('?')
    val hosts = authority.split(',').map { if (it.startsWith("[")) it.substringBefore(']') + "]" else it.substringBefore(':') }
    if (hosts.all { it.lowercase() in LOOPBACK_HOSTS }) return

    val params = jdbcUrl.substringAfter('?', "").split('&').associate { it.substringBefore('=') to it.substringAfter('=', "") }
    // The URL itself is not echoed: it may carry a password parameter.
    require(params["sslmode"] == "verify-full" && !params["sslrootcert"].isNullOrBlank()) {
        "Database URL for a non-local host must set sslmode=verify-full and sslrootcert (see api/README.md)"
    }
}
