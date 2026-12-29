package com.o2otravel.api.db

import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertFailsWith

class DbTlsGuardTest {
    private val remote = "jdbc:postgresql://aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres"
    private val ca = Files.createTempFile("ca", ".crt").also { it.toFile().deleteOnExit() }

    @Test
    fun `loopback hosts need no TLS`() {
        requireVerifiedTls("jdbc:postgresql://127.0.0.1:54329/o2o")
        requireVerifiedTls("jdbc:postgresql://localhost/o2o")
        requireVerifiedTls("jdbc:postgresql://[::1]:5432/o2o")
    }

    @Test
    fun `remote host with verify-full and a root CA is accepted`() {
        requireVerifiedTls("$remote?sslmode=verify-full&sslrootcert=$ca")
    }

    @Test
    fun `remote host without full verification is rejected`() {
        listOf(
            remote,
            "$remote?sslmode=require&sslrootcert=$ca",
            "$remote?sslmode=verify-full&sslrootcert=/nonexistent/ca.crt",
            "$remote?sslmode=verify-full",
            "$remote?sslmode=verify-full&sslrootcert=",
            "jdbc:postgresql://localhost:5432,aws-1-ap-northeast-2.pooler.supabase.com:5432/o2o?sslmode=disable",
        ).forEach { url -> assertFailsWith<IllegalArgumentException>(url) { requireVerifiedTls(url) } }
    }
}
