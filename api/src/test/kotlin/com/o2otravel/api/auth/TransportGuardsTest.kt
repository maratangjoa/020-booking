package com.o2otravel.api.auth

import kotlin.test.Test
import kotlin.test.assertFailsWith

class TransportGuardsTest {

    @Test
    fun `client IP keeps real literals and replaces anything else`() {
        kotlin.test.assertEquals("203.0.113.7", clientIp("203.0.113.7"))
        kotlin.test.assertEquals("0:0:0:0:0:0:0:1", clientIp("::1"))
        listOf(null, "", "junk", "999.1.1.1", "1.2.3", "example.com", "1.2.3.4, 5.6.7.8", "::g")
            .forEach { kotlin.test.assertEquals(UNKNOWN_IP, clientIp(it), "input: $it") }
    }

    @Test
    fun `local session store may be plain`() {
        requireSecureRedis("127.0.0.1", ssl = false, password = "")
        requireSecureRedis("localhost", ssl = false, password = "")
    }

    @Test
    fun `remote session store needs TLS and a password`() {
        assertFailsWith<IllegalArgumentException> { requireSecureRedis("cache.internal", ssl = false, password = "p") }
        assertFailsWith<IllegalArgumentException> { requireSecureRedis("cache.internal", ssl = true, password = "") }
        requireSecureRedis("cache.internal", ssl = true, password = "p")
    }

    @Test
    fun `remote issuer and public origin must be https`() {
        requireHttpsOffLoopback("http://localhost:8180/realms/customer", "issuer")
        requireHttpsOffLoopback("https://id.example.com/realms/customer", "issuer")
        assertFailsWith<IllegalArgumentException> { requireHttpsOffLoopback("http://id.example.com/realms/customer", "issuer") }
        assertFailsWith<IllegalArgumentException> { requireHttpsOffLoopback("http://localhost.example.com", "base") }
        // user-info trick: the host is attacker.example, not localhost
        assertFailsWith<IllegalArgumentException> { requireHttpsOffLoopback("http://localhost@attacker.example/realms/x", "issuer") }
        // opaque / scheme-less: no host, so it is not local and not https
        assertFailsWith<IllegalArgumentException> { requireHttpsOffLoopback("localhost:8180", "issuer") }
    }
}
