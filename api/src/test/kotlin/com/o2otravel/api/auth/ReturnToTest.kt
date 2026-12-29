package com.o2otravel.api.auth

import kotlin.test.Test
import kotlin.test.assertEquals

class ReturnToTest {

    @Test
    fun `same-site paths are kept with their query`() {
        assertEquals("/my", safeReturnTo("/my"))
        assertEquals("/stays/123?checkIn=2027-01-02", safeReturnTo("/stays/123?checkIn=2027-01-02"))
    }

    @Test
    fun `anything that could leave the site falls back to the home page`() {
        listOf(
            null, "", "my", "https://evil.example", "//evil.example", "/\\evil.example", "\\\\evil.example",
            "/\tevil", "/\nevil", "/my\u0000", "javascript:alert(1)", "/" + "a".repeat(600),
        ).forEach { assertEquals("/", safeReturnTo(it), "input: $it") }
    }

    @Test
    fun `login machinery paths are never a destination`() {
        listOf("/api/auth/login", "/oauth2/authorization/customer", "/login/oauth2/code/customer", "/x/../api/me")
            .forEach { assertEquals("/", safeReturnTo(it), "input: $it") }
    }
}
