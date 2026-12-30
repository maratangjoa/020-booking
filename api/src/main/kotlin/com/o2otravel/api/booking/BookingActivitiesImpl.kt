package com.o2otravel.api.booking

import com.o2otravel.api.payment.ConfirmResult
import com.o2otravel.api.payment.PgPayment
import com.o2otravel.api.payment.PgUnavailableException
import com.o2otravel.api.payment.TossClient
import io.temporal.failure.ApplicationFailure
import java.util.UUID
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component

/** Saga steps that talk to the PG. Run outside any DB transaction, so a slow PG never holds a connection. */
@Component
class PaymentActivitiesImpl(private val store: BookingStore, private val toss: TossClient) : PaymentActivities {

    override fun approve(bookingId: String, request: PaymentConfirmation): Approval {
        val expected = store.expectedPayment(UUID.fromString(bookingId))
        // The API checked this too; the saga re-checks against the DB rather than trusting its own input (A2-8).
        if (expected.status != HELD) declined("NOT_PAYABLE", "결제할 수 없는 예약이에요.")
        if (request.orderId != expected.orderId || request.amount != expected.amount) declined("AMOUNT_MISMATCH", "결제 금액이 주문 금액과 달라요.")
        return when (val result = toss.confirm(request.paymentKey, request.orderId, request.amount, BookingStore.confirmKey(request.orderId))) {
            is ConfirmResult.Declined -> declined(result.code, result.message)
            is ConfirmResult.Approved -> {
                val p = result.payment
                // Not DONE yet (e.g. a virtual account waiting for a deposit) is not a decline: money may still arrive,
                // so the saga must look it up again rather than release the room (review C1).
                if (p.status != DONE) throw PgUnavailableException("PG payment for ${p.orderId} is ${p.status}")
                if (!p.matches(request.paymentKey, expected)) throw PgUnavailableException("PG approved a different payment, order or amount")
                p.toApproval()
            }
        }
    }

    /**
     * After the PG never answered: an [Approval] if the money was taken, null only when the PG says for certain that
     * it was not (no payment, or aborted / expired / cancelled). Anything else throws, so the persistent retry keeps
     * the room held instead of releasing it while a charge may still complete (review C1).
     */
    override fun lookup(bookingId: String): Approval? {
        val expected = store.expectedPayment(UUID.fromString(bookingId))
        val p = toss.findByOrderId(expected.orderId) ?: return null
        return when {
            p.status == DONE && p.orderId == expected.orderId && p.totalAmount == expected.amount -> p.toApproval()
            p.status == DONE -> {
                log.error("PG holds a DONE payment for {} that does not match the order; needs manual reconciliation", expected.orderId)
                throw IllegalStateException("PG payment for ${expected.orderId} does not match the order")
            }
            p.status in NO_MONEY -> null
            else -> throw PgUnavailableException("PG payment for ${expected.orderId} is still ${p.status}")
        }
    }

    private fun PgPayment.matches(paymentKey: String, expected: PaymentTarget) =
        this.paymentKey == paymentKey && orderId == expected.orderId && totalAmount == expected.amount

    private fun declined(code: String, message: String): Nothing =
        throw ApplicationFailure.newNonRetryableFailure(message, DECLINED, code)

    private fun PgPayment.toApproval() =
        Approval(paymentKey, method, totalAmount, approvedAt, cardIssuer, cardNumberMasked, transactionKey)

    private companion object {
        const val DONE = "DONE"
        const val HELD = "HELD"
        /** Toss end states in which the buyer keeps their money. */
        val NO_MONEY = setOf("ABORTED", "EXPIRED", "CANCELED")
        val log = LoggerFactory.getLogger(PaymentActivitiesImpl::class.java)
    }
}

/** Saga steps that change our own rows; each one is safe to run again (status-guarded in [BookingStore]). */
@Component
class BookingActivitiesImpl(private val store: BookingStore) : BookingActivities {
    override fun finalize(bookingId: String, approval: Approval) = store.finalize(UUID.fromString(bookingId), approval)

    override fun release(bookingId: String, outcome: String, failureCode: String?) =
        store.release(UUID.fromString(bookingId), ReleaseOutcome.valueOf(outcome), failureCode)
}
