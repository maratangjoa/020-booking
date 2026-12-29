package com.o2otravel.api.db

import kotlin.test.Test
import kotlin.test.assertFailsWith

class DbTlsGuardTest {
    private val remote = "jdbc:postgresql://aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres"

    @Test
    fun `loopback hosts need no TLS`() {
        requireVerifiedTls("jdbc:postgresql://127.0.0.1:54329/o2o")
        requireVerifiedTls("jdbc:postgresql://localhost/o2o")
        requireVerifiedTls("jdbc:postgresql://[::1]:5432/o2o")
    }

    @Test
    fun `remote host with verify-full and a root CA is accepted`() {
        requireVerifiedTls("$remote?sslmode=verify-full&sslrootcert=/etc/ca.crt")
    }

    @Test
    fun `remote host without full verification is rejected`() {
        listOf(
            remote,
            "$remote?sslmode=require&sslrootcert=/etc/ca.crt",
            "$remote?sslmode=verify-full",
            "$remote?sslmode=verify-full&sslrootcert=",
            "jdbc:postgresql://localhost:5432,aws-1-ap-northeast-2.pooler.supabase.com:5432/o2o?sslmode=disable",
        ).forEach { url -> assertFailsWith<IllegalArgumentException>(url) { requireVerifiedTls(url) } }
    }
}
