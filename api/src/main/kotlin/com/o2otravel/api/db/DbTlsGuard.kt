package com.o2otravel.api.db

import java.nio.file.Files
import java.nio.file.Path
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component

/**
 * Refuses to start when a non-local database URL lacks full TLS verification or its root CA file is unreadable.
 * A readable but wrong CA is not caught here: every connection then fails the handshake and health reports DOWN.
 */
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

internal val LOOPBACK_HOSTS = setOf("localhost", "127.0.0.1", "[::1]")

/** Loopback is exempt; anything else needs sslmode=verify-full and a readable root CA file (sslrootcert). */
fun requireVerifiedTls(jdbcUrl: String) {
    val authority = jdbcUrl.removePrefix("jdbc:postgresql://").substringBefore('/').substringBefore('?')
    val hosts = authority.split(',').map { if (it.startsWith("[")) it.substringBefore(']') + "]" else it.substringBefore(':') }
    if (hosts.all { it.lowercase() in LOOPBACK_HOSTS }) return

    val params = jdbcUrl.substringAfter('?', "").split('&').associate { it.substringBefore('=') to it.substringAfter('=', "") }
    // The URL itself is not echoed: it may carry a password parameter.
    require(params["sslmode"] == "verify-full" && !params["sslrootcert"].isNullOrBlank()) {
        "Database URL for a non-local host must set sslmode=verify-full and sslrootcert (see api/README.md)"
    }
    require(Files.isReadable(Path.of(params.getValue("sslrootcert")))) { "sslrootcert file is missing or unreadable" }
}
