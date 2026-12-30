package com.o2otravel.api.payment

import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertNull
import tools.jackson.databind.json.JsonMapper

/** Toss API answers, served by a local fake PG (no network, runs in CI). */
class TossClientTest {
    private data class Seen(val method: String, val path: String, val auth: String?, val idempotencyKey: String?, val body: String)
    private val seen = CopyOnWriteArrayList<Seen>()
    private val routes = mutableMapOf<String, Pair<Int, String>>()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
        createContext("/") { ex ->
            val body = ex.requestBody.readAllBytes().toString(Charsets.UTF_8)
            seen += Seen(ex.requestMethod, ex.requestURI.path, ex.requestHeaders.getFirst("Authorization"), ex.requestHeaders.getFirst("Idempotency-Key"), body)
            val (status, reply) = routes["${ex.requestMethod} ${ex.requestURI.path}"] ?: (500 to "{}")
            val bytes = reply.toByteArray()
            ex.sendResponseHeaders(status, bytes.size.toLong())
            ex.responseBody.use { it.write(bytes) }
        }
        start()
    }
    private val client = TossClient(JsonMapper.builder().build(), "test_gsk_unit", "http://127.0.0.1:${server.address.port}")

    @AfterTest
    fun stop() = server.stop(0)

    private val done = """{"paymentKey":"pk_1","orderId":"O2O-AB23CD45EF","status":"DONE","totalAmount":272800,"method":"카드",
        "approvedAt":"2027-01-10T10:00:00+09:00","lastTransactionKey":"tx_1","card":{"issuerCode":"61","number":"43301234****123*"}}"""

    @Test
    fun `approval sends secret key and idempotency key, and maps the payment`() {
        routes["POST /v1/payments/confirm"] = 200 to done

        val result = client.confirm("pk_1", "O2O-AB23CD45EF", 272800, "confirm-O2O-AB23CD45EF")

        val approved = assertIs<ConfirmResult.Approved>(result).payment
        assertEquals(272800, approved.totalAmount)
        assertEquals("CARD", approved.method)
        assertEquals("43301234****123*", approved.cardNumberMasked)
        val call = seen.single()
        assertEquals("Basic " + Base64.getEncoder().encodeToString("test_gsk_unit:".toByteArray()), call.auth)
        assertEquals("confirm-O2O-AB23CD45EF", call.idempotencyKey)
        assertEquals(272800, JsonMapper.builder().build().readTree(call.body).get("amount").asLong())
    }

    @Test
    fun `a card refusal is a decline, not a retry`() {
        routes["POST /v1/payments/confirm"] = 400 to """{"code":"REJECT_CARD_PAYMENT","message":"한도초과 혹은 잔액부족으로 결제에 실패했습니다."}"""

        val declined = assertIs<ConfirmResult.Declined>(client.confirm("pk_1", "O2O-AB23CD45EF", 1000, "k"))

        assertEquals("REJECT_CARD_PAYMENT", declined.code)
        // Toss also answers card-company refusals with 403; that is the buyer's card, not our credentials.
        routes["POST /v1/payments/confirm"] = 403 to """{"code":"REJECT_CARD_COMPANY","message":"카드사에서 거절했습니다."}"""
        assertIs<ConfirmResult.Declined>(client.confirm("pk_1", "O2O-AB23CD45EF", 1000, "k"))
    }

    @Test
    fun `server errors, in-flight duplicates and our own bad key are retried`() {
        listOf(500 to """{"code":"FAILED_INTERNAL_SYSTEM_PROCESSING"}""", 409 to """{"code":"IDEMPOTENT_REQUEST_PROCESSING"}""",
            401 to """{"code":"UNAUTHORIZED_KEY"}""", 400 to """{"code":"PROVIDER_ERROR"}""", 429 to """{"code":"TOO_MANY_REQUESTS"}""",
            408 to "", 403 to """{"code":"INCORRECT_BASIC_AUTH_FORMAT"}""").forEach { reply ->
            routes["POST /v1/payments/confirm"] = reply
            assertFailsWith<PgUnavailableException>(reply.toString()) { client.confirm("pk_1", "O2O-AB23CD45EF", 1000, "k") }
        }
    }

    @Test
    fun `already processed reads the real payment instead of failing`() {
        routes["POST /v1/payments/confirm"] = 400 to """{"code":"ALREADY_PROCESSED_PAYMENT","message":"이미 처리된 결제 입니다."}"""
        routes["GET /v1/payments/orders/O2O-AB23CD45EF"] = 200 to done

        assertIs<ConfirmResult.Approved>(client.confirm("pk_1", "O2O-AB23CD45EF", 272800, "k"))
    }

    @Test
    fun `lookup of an unknown order is null`() {
        routes["GET /v1/payments/orders/O2O-NOPE000000"] = 404 to """{"code":"NOT_FOUND_PAYMENT"}"""

        assertNull(client.findByOrderId("O2O-NOPE000000"))
    }

    @Test
    fun `an unreachable PG or a missing key is unknown, never declined`() {
        server.stop(0)
        assertFailsWith<PgUnavailableException> { client.confirm("pk_1", "O2O-AB23CD45EF", 1000, "k") }
        val unconfigured = TossClient(JsonMapper.builder().build(), "", "http://127.0.0.1:1")
        assertFailsWith<PgUnavailableException> { unconfigured.findByOrderId("O2O-AB23CD45EF") }
    }
}
