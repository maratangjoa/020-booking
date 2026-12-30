package com.o2otravel.api.booking

import io.temporal.activity.ActivityInterface
import io.temporal.activity.ActivityMethod
import io.temporal.activity.ActivityOptions
import io.temporal.common.RetryOptions
import io.temporal.failure.ActivityFailure
import io.temporal.failure.ApplicationFailure
import io.temporal.workflow.UpdateMethod
import io.temporal.workflow.UpdateValidatorMethod
import io.temporal.workflow.Workflow
import io.temporal.workflow.WorkflowInterface
import io.temporal.workflow.WorkflowMethod
import java.time.Duration

/**
 * Workflow input: ids and durations only, never personal data (it is kept in Temporal's history). The hold is a
 * relative duration measured by the DB, so a clock difference between the DB and Temporal cannot shorten it.
 */
data class BookingSagaInput(val bookingId: String, val holdSeconds: Long)

/** CONFIRMED, DECLINED (PG refused, rooms released) or EXPIRED (hold ran out before payment). */
data class ConfirmOutcome(val status: String, val code: String? = null, val message: String? = null)

/**
 * One booking from "rooms held" to "confirmed" or "released" (docs/11 A2-1). Timer and payment arrive as
 * events the workflow handles one at a time, so an expiry and a payment can never both win.
 */
@WorkflowInterface
interface BookingWorkflow {
    @WorkflowMethod
    fun run(input: BookingSagaInput): String

    /** Refused once expired, or for a second, different paymentKey; the same paymentKey gets the same outcome. */
    @UpdateMethod
    fun confirmPayment(request: PaymentConfirmation): ConfirmOutcome

    @UpdateValidatorMethod(updateName = "confirmPayment")
    fun validateConfirm(request: PaymentConfirmation)
}

@ActivityInterface
interface PaymentActivities {
    /** Throws a non-retryable [DECLINED] failure when the PG refuses; transient errors are retried by Temporal. */
    @ActivityMethod(name = "approvePayment")
    fun approve(bookingId: String, request: PaymentConfirmation): Approval

    /** The PG's own record for the order, when our confirm calls never got an answer. null = never approved. */
    @ActivityMethod(name = "lookupPayment")
    fun lookup(bookingId: String): Approval?
}

@ActivityInterface
interface BookingActivities {
    @ActivityMethod(name = "finalizeBooking")
    fun finalize(bookingId: String, approval: Approval)

    @ActivityMethod(name = "releaseBooking")
    fun release(bookingId: String, outcome: String, failureCode: String?)
}

const val DECLINED = "PAYMENT_DECLINED"
const val BOOKING_TASK_QUEUE = "booking"

class BookingWorkflowImpl : BookingWorkflow {
    // Approve: retry an unknown outcome for up to 2 minutes with the same idempotency key, then ask the PG (A2-9).
    private val approver = Workflow.newActivityStub(
        PaymentActivities::class.java,
        ActivityOptions.newBuilder()
            .setStartToCloseTimeout(Duration.ofSeconds(70))
            .setScheduleToCloseTimeout(Duration.ofMinutes(2))
            .setRetryOptions(RetryOptions.newBuilder().setInitialInterval(Duration.ofSeconds(2)).setDoNotRetry(DECLINED).build())
            .build(),
    )

    // Money already moved (or may have): these steps retry until they succeed, with an alert-worthy backoff.
    private val persistent = ActivityOptions.newBuilder()
        .setStartToCloseTimeout(Duration.ofSeconds(30))
        .setRetryOptions(RetryOptions.newBuilder().setInitialInterval(Duration.ofSeconds(1)).setMaximumInterval(Duration.ofMinutes(5)).build())
        .build()
    private val looker = Workflow.newActivityStub(PaymentActivities::class.java, persistent)
    private val steps = Workflow.newActivityStub(BookingActivities::class.java, persistent)

    private var request: PaymentConfirmation? = null
    private var outcome: ConfirmOutcome? = null
    private var expired = false

    override fun run(input: BookingSagaInput): String {
        val paid = Workflow.await(Duration.ofSeconds(input.holdSeconds.coerceAtLeast(0))) { request != null }
        val confirmation = request
        if (!paid || confirmation == null) {
            expired = true
            steps.release(input.bookingId, ReleaseOutcome.EXPIRED.name, null)
            return finish(ConfirmOutcome("EXPIRED"))
        }
        val approval = try {
            approver.approve(input.bookingId, confirmation)
        } catch (e: ActivityFailure) {
            val cause = e.cause as? ApplicationFailure
            if (cause?.type == DECLINED) {
                val code = cause.details.get(String::class.java)
                steps.release(input.bookingId, ReleaseOutcome.DECLINED.name, code)
                return finish(ConfirmOutcome("DECLINED", code, cause.originalMessage))
            }
            // Never got an answer: only the PG knows whether money moved.
            looker.lookup(input.bookingId) ?: run {
                steps.release(input.bookingId, ReleaseOutcome.PAYMENT_UNCONFIRMED.name, "PG_NO_ANSWER")
                return finish(ConfirmOutcome("DECLINED", "PG_NO_ANSWER", null))
            }
        }
        steps.finalize(input.bookingId, approval)
        return finish(ConfirmOutcome("CONFIRMED"))
    }

    override fun validateConfirm(request: PaymentConfirmation) {
        check(!expired) { "EXPIRED" }
        val first = this.request
        check(first == null || first.paymentKey == request.paymentKey) { "ANOTHER_PAYMENT" }
    }

    override fun confirmPayment(request: PaymentConfirmation): ConfirmOutcome {
        if (this.request == null) this.request = request
        Workflow.await { outcome != null }
        return checkNotNull(outcome)
    }

    /** Lets a waiting confirmPayment call return its answer before the workflow closes. */
    private fun finish(result: ConfirmOutcome): String {
        outcome = result
        Workflow.await { Workflow.isEveryHandlerFinished() }
        return result.status
    }
}
