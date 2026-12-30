package com.o2otravel.api.payment

import java.net.http.HttpClient
import java.time.Duration
import java.util.Base64
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatusCode
import org.springframework.http.MediaType
import org.springframework.http.client.JdkClientHttpRequestFactory
import org.springframework.stereotype.Component
import org.springframework.web.client.ResourceAccessException
import org.springframework.web.client.RestClient
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper

/** A payment as the PG reports it (only the fields we keep). */
data class PgPayment(
    val paymentKey: String,
    val orderId: String,
    val status: String,
    val totalAmount: Long,
    val method: String?,
    val approvedAt: String?,
    val cardIssuer: String?,
    val cardNumberMasked: String?,
    val transactionKey: String?,
)

sealed interface ConfirmResult {
    data class Approved(val payment: PgPayment) : ConfirmResult
    /** The PG refused (card declined, bad amount, expired auth…): no money moved. */
    data class Declined(val code: String, val message: String) : ConfirmResult
}

/** Timeout, 5xx or an in-flight duplicate: the outcome is unknown, retry with the same idempotency key. */
class PgUnavailableException(message: String, cause: Throwable? = null) : RuntimeException(message, cause)

/**
 * Toss Payments core API (docs/11 A2-7~9): POST /v1/payments/confirm and GET /v1/payments/orders/{orderId}.
 * The secret key goes only in Basic auth from this server; the browser holds the client key alone.
 */
@Component
class TossClient(
    private val json: ObjectMapper,
    @Value("\${toss.secret-key:}") secretKey: String,
    @Value("\${toss.api-base:https://api.tosspayments.com}") apiBase: String,
) {
    /** Without a secret key no payment can be approved, so bookings are refused up front (review M). */
    val configured = secretKey.isNotBlank()
    private val http = RestClient.builder()
        .baseUrl(apiBase)
        .requestFactory(
            JdkClientHttpRequestFactory(HttpClient.newBuilder().connectTimeout(CONNECT_TIMEOUT).build()).apply { setReadTimeout(READ_TIMEOUT) },
        )
        .defaultHeader("Authorization", "Basic " + Base64.getEncoder().encodeToString("$secretKey:".toByteArray()))
        .build()

    fun confirm(paymentKey: String, orderId: String, amount: Long, idempotencyKey: String): ConfirmResult {
        val (status, body) = call {
            http.post().uri("/v1/payments/confirm")
                .header("Idempotency-Key", idempotencyKey)
                .contentType(MediaType.APPLICATION_JSON)
                .body(json.writeValueAsString(mapOf("paymentKey" to paymentKey, "orderId" to orderId, "amount" to amount)))
        }
        if (status.is2xxSuccessful) return ConfirmResult.Approved(parse(body))
        val (code, message) = error(body)
        return when {
            // Already approved earlier (e.g. our first call timed out after the PG committed): read the real state.
            code in ALREADY_DONE -> findByOrderId(orderId)?.takeIf { it.status == DONE }?.let { ConfirmResult.Approved(it) }
                ?: throw PgUnavailableException("PG says $code but has no approved payment for $orderId")
            status.is5xxServerError || status.value() in RETRY_STATUSES || code in TRANSIENT -> throw PgUnavailableException("PG $status $code")
            // Our own key is wrong: not the customer's fault, and retrying later (after a fix) may still succeed.
            // A plain 403 is not: Toss answers card refusals (REJECT_CARD_COMPANY…) with 403 (review M7).
            status.value() == HTTP_UNAUTHORIZED || code in OUR_CREDENTIALS -> throw PgUnavailableException("PG rejected our credentials ($code)")
            else -> ConfirmResult.Declined(code, message)
        }
    }

    /** null = the PG has no payment for this order (never approved). */
    fun findByOrderId(orderId: String): PgPayment? {
        val (status, body) = call { http.get().uri("/v1/payments/orders/{orderId}", orderId) }
        if (status.value() == HTTP_NOT_FOUND) return null
        if (!status.is2xxSuccessful) throw PgUnavailableException("PG lookup $status ${error(body).first}")
        return parse(body)
    }

    private fun call(request: () -> RestClient.RequestHeadersSpec<*>): Pair<HttpStatusCode, String> {
        if (!configured) throw PgUnavailableException("TOSS_SECRET_KEY is not set")
        return try {
            request().exchange { _, res -> res.statusCode to res.body.readAllBytes().toString(Charsets.UTF_8) }
        } catch (e: ResourceAccessException) {
            throw PgUnavailableException("PG unreachable", e)
        }
    }

    private fun parse(body: String): PgPayment {
        val node = runCatching { json.readTree(body) }.getOrElse { throw PgUnavailableException("PG response is not JSON", it) }
        val card = node.get("card")?.takeUnless { it.isNull }
        return PgPayment(
            paymentKey = node.text("paymentKey") ?: throw PgUnavailableException("PG response without paymentKey"),
            orderId = node.text("orderId") ?: throw PgUnavailableException("PG response without orderId"),
            status = node.text("status") ?: "UNKNOWN",
            totalAmount = node.get("totalAmount")?.takeIf { it.isIntegralNumber && it.canConvertToLong() }?.asLong()
                ?: throw PgUnavailableException("PG response without amount"),
            method = METHODS[node.text("method")],
            approvedAt = node.text("approvedAt"),
            cardIssuer = card?.text("issuerCode"),
            cardNumberMasked = card?.text("number"),
            transactionKey = node.text("lastTransactionKey"),
        )
    }

    private fun error(body: String): Pair<String, String> {
        val node = runCatching { json.readTree(body) }.getOrNull()
        return (node?.text("code") ?: "UNKNOWN").take(MAX_CODE) to (node?.text("message") ?: "결제를 승인하지 못했어요.").take(MAX_MESSAGE)
    }

    private fun JsonNode.text(field: String): String? = get(field)?.takeIf { it.isString }?.asString()

    private companion object {
        val CONNECT_TIMEOUT: Duration = Duration.ofSeconds(3)
        // Card networks can be slow to answer a confirm; the saga retries with the same key on timeout anyway.
        val READ_TIMEOUT: Duration = Duration.ofSeconds(30)
        const val DONE = "DONE"
        const val HTTP_UNAUTHORIZED = 401
        const val HTTP_NOT_FOUND = 404
        /** 408 timeout, 409 in-flight duplicate, 429 throttled: the outcome is unknown, never a decline. */
        val RETRY_STATUSES = setOf(408, 409, 429)
        val OUR_CREDENTIALS = setOf("UNAUTHORIZED_KEY", "INCORRECT_BASIC_AUTH_FORMAT")
        const val MAX_CODE = 64
        const val MAX_MESSAGE = 200
        val ALREADY_DONE = setOf("ALREADY_PROCESSED_PAYMENT", "ALREADY_COMPLETED_PAYMENT")
        val TRANSIENT = setOf("PROVIDER_ERROR", "FAILED_INTERNAL_SYSTEM_PROCESSING", "FAILED_PAYMENT_INTERNAL_SYSTEM_PROCESSING",
            "IDEMPOTENT_REQUEST_PROCESSING", "ALREADY_PROCESSING_REQUEST", "UNKNOWN_PAYMENT_ERROR")
        // payment.method CHECK values; other methods (휴대폰, 상품권) are stored as NULL.
        val METHODS = mapOf("카드" to "CARD", "가상계좌" to "VIRTUAL_ACCOUNT", "계좌이체" to "TRANSFER", "간편결제" to "EASY_PAY")
    }
}
