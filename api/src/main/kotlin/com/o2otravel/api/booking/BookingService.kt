package com.o2otravel.api.booking

import com.o2otravel.api.BadRequestException
import com.o2otravel.api.ConflictException
import com.o2otravel.api.DependencyUnavailableException
import com.o2otravel.api.ForbiddenException
import com.o2otravel.api.NotFoundException
import com.o2otravel.api.PaymentDeclinedException
import com.o2otravel.api.db.Actor
import com.o2otravel.api.member.ConsentRepository
import com.o2otravel.api.payment.TossClient
import io.temporal.api.enums.v1.WorkflowIdReusePolicy
import io.temporal.client.UpdateOptions
import io.temporal.client.WorkflowClient
import io.temporal.client.WorkflowExecutionAlreadyStarted
import io.temporal.client.WorkflowNotFoundException
import io.temporal.client.WorkflowOptions
import io.temporal.client.WorkflowUpdateException
import io.temporal.client.WorkflowUpdateStage
import io.temporal.client.WorkflowUpdateTimeoutOrCancelledException
import java.time.Clock
import java.time.Duration
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Service

/** CONFIRMED, or PROCESSING when the PG is slow (the page then polls GET /api/bookings/{no}). */
data class ConfirmView(val bookingNo: String, val status: String)

@Service
class BookingService(
    private val store: BookingStore,
    private val workflows: WorkflowClient,
    private val consents: ConsentRepository,
    private val toss: TossClient,
    private val clock: Clock,
    @Value("\${o2o.booking.hold-minutes:10}") holdMinutes: Long,
    @Value("\${o2o.booking.confirm-wait-seconds:25}") private val confirmWaitSeconds: Long,
    @Value("\${o2o.consent.third-party-version}") private val thirdPartyVersion: String,
) {
    private val holdFor: Duration = Duration.ofMinutes(holdMinutes)

    fun create(actor: Actor, key: String, body: CreateBookingBody, clientIp: String): BookingView {
        if (consents.onboardingRequired(actor)) throw ForbiddenException("ONBOARDING_REQUIRED", "약관 동의를 마친 뒤 예약할 수 있어요.")
        // No secret key = no payment can ever be approved: refuse before holding rooms.
        if (!toss.configured) throw DependencyUnavailableException("toss secret key missing")
        val request = body.validate(today())
        val bookingId = store.createPending(actor, request, key, thirdPartyVersion, clientIp)
        val view = when (val held = store.hold(bookingId, holdFor)) {
            is HoldResult.Refused -> throw ConflictException(held.reason.name, refusalMessage(held.reason))
            is HoldResult.Held -> held.view
        }
        // A replay of a HELD booking starts the saga again if the first request died before starting it.
        if (view.status == "HELD") startSaga(view)
        return view
    }

    fun confirm(actor: Actor, bookingNo: String, body: PaymentConfirmBody): ConfirmView {
        val request = body.validate()
        val target = store.paymentTarget(actor, bookingNo) ?: throw NotFoundException(NOT_FOUND)
        if (request.orderId != target.orderId || request.amount != target.amount) throw BadRequestException("결제 금액이 주문 금액과 달라요.")
        if (target.status != "HELD") return endState(bookingNo, target)
        val outcome = try {
            workflows.newUntypedWorkflowStub(BookingStore.workflowId(target.bookingId)).startUpdate(
                UpdateOptions.newBuilder(ConfirmOutcome::class.java)
                    .setUpdateName("confirmPayment")
                    // Same paymentKey = same update: a refresh joins the first call instead of starting another.
                    .setUpdateId("confirm-${request.paymentKey}")
                    .setWaitForStage(WorkflowUpdateStage.ACCEPTED)
                    .build(),
                request,
            ).getResultAsync(confirmWaitSeconds, TimeUnit.SECONDS).get()
        } catch (e: ExecutionException) {
            when (e.cause) {
                is TimeoutException, is WorkflowUpdateTimeoutOrCancelledException -> return ConfirmView(bookingNo, "PROCESSING")
                is WorkflowUpdateException -> return settled(actor, bookingNo)
                else -> throw DependencyUnavailableException("payment update failed", e)
            }
        } catch (e: WorkflowUpdateException) {
            return settled(actor, bookingNo)
        } catch (e: WorkflowNotFoundException) {
            return settled(actor, bookingNo)
        } catch (e: WorkflowUpdateTimeoutOrCancelledException) {
            return ConfirmView(bookingNo, "PROCESSING")
        } catch (e: io.temporal.client.WorkflowServiceException) {
            throw DependencyUnavailableException("temporal unavailable", e)
        }
        return when (outcome.status) {
            "CONFIRMED" -> ConfirmView(bookingNo, "CONFIRMED")
            "DECLINED" -> throw PaymentDeclinedException(outcome.code ?: "PAYMENT_DECLINED", declineMessage(outcome))
            else -> throw expired()
        }
    }

    fun detail(actor: Actor, bookingNo: String): BookingDetail =
        (if (isBookingNo(bookingNo)) store.detail(actor, bookingNo) else null) ?: throw NotFoundException(NOT_FOUND)

    private fun startSaga(view: BookingView) {
        val stub = workflows.newWorkflowStub(
            BookingWorkflow::class.java,
            WorkflowOptions.newBuilder()
                .setWorkflowId(BookingStore.workflowId(view.bookingId))
                .setTaskQueue(BOOKING_TASK_QUEUE)
                .setWorkflowIdReusePolicy(WorkflowIdReusePolicy.WORKFLOW_ID_REUSE_POLICY_REJECT_DUPLICATE)
                .build(),
        )
        try {
            WorkflowClient.start(stub::run, BookingSagaInput(view.bookingId.toString(), view.holdSecondsLeft))
        } catch (e: WorkflowExecutionAlreadyStarted) {
            return
        } catch (e: RuntimeException) {
            // The start may have reached Temporal before failing: release only when no saga exists. If Temporal
            // cannot even answer, keep the hold; StaleHoldSweeper releases it once Temporal confirms there is none.
            log.error("could not start booking saga for {}", view.bookingNo, e)
            if (sagaMissing(view.bookingId)) store.release(view.bookingId, ReleaseOutcome.NOT_STARTED, null)
            throw DependencyUnavailableException("temporal unavailable", e)
        }
    }

    private fun sagaMissing(bookingId: java.util.UUID): Boolean = try {
        workflows.newUntypedWorkflowStub(BookingStore.workflowId(bookingId)).describe()
        false
    } catch (e: WorkflowNotFoundException) {
        true
    } catch (e: RuntimeException) {
        log.warn("could not tell whether the saga for {} exists", bookingId, e)
        false
    }

    /** The workflow already finished or refused the update: the DB says how it ended. */
    private fun settled(actor: Actor, bookingNo: String): ConfirmView =
        endState(bookingNo, store.paymentTarget(actor, bookingNo) ?: throw NotFoundException(NOT_FOUND))

    /** HELD = another payment attempt is still running (the page polls); FAILED says why through the history reason. */
    private fun endState(bookingNo: String, target: PaymentTarget): ConfirmView = when (target.status) {
        "CONFIRMED" -> ConfirmView(bookingNo, "CONFIRMED")
        "HELD" -> ConfirmView(bookingNo, "PROCESSING")
        else -> when (store.lastReason(target.bookingId)) {
            ReleaseOutcome.DECLINED.name -> throw PaymentDeclinedException("PAYMENT_DECLINED", "결제가 승인되지 않아 예약이 취소됐어요.")
            ReleaseOutcome.PAYMENT_UNCONFIRMED.name -> throw PaymentDeclinedException("PG_NO_ANSWER", NO_ANSWER)
            else -> throw expired()
        }
    }

    private fun today(): LocalDate = LocalDate.now(clock.withZone(SEOUL))

    private fun expired() = ConflictException("BOOKING_EXPIRED", "결제 가능 시간이 지났어요. 객실을 다시 골라 주세요.")

    private fun declineMessage(outcome: ConfirmOutcome) = when (outcome.code) {
        "PG_NO_ANSWER" -> NO_ANSWER
        else -> outcome.message ?: "결제가 승인되지 않았어요."
    }

    private fun refusalMessage(reason: Unavailable) = when (reason) {
        Unavailable.SOLD_OUT -> "방금 다른 분이 예약해 남은 객실이 없어요."
        Unavailable.OCCUPANCY -> "객실 최대 인원을 넘어요."
        Unavailable.MIN_STAY -> "이 날짜는 더 긴 숙박만 예약할 수 있어요."
        Unavailable.NOT_SELLABLE -> "지금은 예약할 수 없는 상품이에요."
    }

    private companion object {
        val log = LoggerFactory.getLogger(BookingService::class.java)
        val SEOUL: ZoneId = ZoneId.of("Asia/Seoul")
        const val NOT_FOUND = "예약을 찾을 수 없어요."
        // Only said after Toss reported the order as never paid (not found, aborted, expired or canceled).
        const val NO_ANSWER = "결제가 완료되지 않아 예약을 취소했어요. 청구된 금액은 없어요."
    }
}
