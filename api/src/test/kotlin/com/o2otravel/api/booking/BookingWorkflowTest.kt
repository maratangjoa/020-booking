package com.o2otravel.api.booking

import io.temporal.client.WorkflowClient
import io.temporal.client.WorkflowOptions
import io.temporal.client.WorkflowStub
import io.temporal.client.WorkflowUpdateException
import io.temporal.failure.ApplicationFailure
import io.temporal.testing.TestEnvironmentOptions
import io.temporal.testing.TestWorkflowEnvironment
import java.time.Duration
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

/** The saga's decisions with fake activities, on Temporal's in-memory test server with time skipping (runs in CI). */
class BookingWorkflowTest {
    private val env = TestWorkflowEnvironment.newInstance(
        TestEnvironmentOptions.newBuilder()
            .setWorkflowClientOptions(io.temporal.client.WorkflowClientOptions.newBuilder().setDataConverter(TemporalConfig.dataConverter()).build())
            .build(),
    )
    private val log = CopyOnWriteArrayList<String>()
    private val approvals = AtomicInteger()

    /** What the fake PG does on approve: approve, decline, or fail as if it never answered. */
    private var pg: (PaymentConfirmation) -> Approval = { approval(it) }
    private var lookupResult: Approval? = null

    private val payments = object : PaymentActivities {
        override fun approve(bookingId: String, request: PaymentConfirmation): Approval {
            approvals.incrementAndGet()
            return pg(request)
        }

        override fun lookup(bookingId: String): Approval? = lookupResult.also { log += "lookup" }
    }
    private val bookings = object : BookingActivities {
        override fun finalize(bookingId: String, approval: Approval) { log += "finalize:${approval.paymentKey}" }
        override fun release(bookingId: String, outcome: String, failureCode: String?) { log += "release:$outcome:${failureCode.orEmpty()}" }
    }

    init {
        env.newWorker(BOOKING_TASK_QUEUE).apply {
            registerWorkflowImplementationTypes(BookingWorkflowImpl::class.java)
            registerActivitiesImplementations(payments, bookings)
        }
        env.start()
    }

    @AfterTest
    fun close() = env.close()

    private val request = PaymentConfirmation("pk_1", "O2O-AB23CD45EF", 272800)

    private fun approval(r: PaymentConfirmation) = Approval(r.paymentKey, "CARD", r.amount, null, null, null, "tx")

    private fun start(holdFor: Duration = Duration.ofMinutes(10)): BookingWorkflow {
        val id = "booking-test-${System.nanoTime()}"
        val stub = env.workflowClient.newWorkflowStub(BookingWorkflow::class.java, WorkflowOptions.newBuilder().setWorkflowId(id).setTaskQueue(BOOKING_TASK_QUEUE).build())
        WorkflowClient.start(stub::run, BookingSagaInput("00000000-0000-0000-0000-000000000001", holdFor.seconds))
        return stub
    }

    private fun result(stub: BookingWorkflow): String = WorkflowStub.fromTyped(stub).getResult(String::class.java)

    @Test
    fun `no payment within the hold releases the rooms`() {
        val stub = start()

        env.sleep(Duration.ofMinutes(11))

        assertEquals("EXPIRED", result(stub))
        assertEquals(listOf("release:EXPIRED:"), log)
        // Closed workflow: the API reads the DB instead (BookingService.settled).
        assertFailsWith<io.temporal.client.WorkflowException> { stub.confirmPayment(request) }
    }

    @Test
    fun `payment approves once and confirms`() {
        val stub = start()

        assertEquals(ConfirmOutcome("CONFIRMED"), stub.confirmPayment(request))
        assertEquals("CONFIRMED", result(stub))
        assertEquals(listOf("finalize:pk_1"), log)
        assertEquals(1, approvals.get())
    }

    @Test
    fun `a second, different payment for the same booking is refused`() {
        pg = { Thread.sleep(300); approval(it) }
        val stub = start()
        val first = Thread { stub.confirmPayment(request) }.apply { start() }
        Thread.sleep(100)

        assertFailsWith<WorkflowUpdateException> { stub.confirmPayment(request.copy(paymentKey = "pk_other")) }
        first.join()
        assertEquals(1, approvals.get())
    }

    @Test
    fun `a decline gives the rooms back`() {
        pg = { throw ApplicationFailure.newNonRetryableFailure("한도 초과", DECLINED, "REJECT_CARD_PAYMENT") }
        val stub = start()

        val outcome = stub.confirmPayment(request)

        assertEquals("DECLINED", outcome.status)
        assertEquals("REJECT_CARD_PAYMENT", outcome.code)
        assertEquals(listOf("release:DECLINED:REJECT_CARD_PAYMENT"), log)
    }

    @Test
    fun `when the PG never answers, its own record decides`() {
        pg = { throw IllegalStateException("timeout") }
        lookupResult = approval(request)
        val stub = start()

        assertEquals("CONFIRMED", stub.confirmPayment(request).status)
        assertEquals(listOf("lookup", "finalize:pk_1"), log)
    }

    @Test
    fun `no answer and no PG record releases instead of guessing`() {
        pg = { throw IllegalStateException("timeout") }
        val stub = start()

        val outcome = stub.confirmPayment(request)

        assertEquals("DECLINED", outcome.status)
        assertEquals(listOf("lookup", "release:PAYMENT_UNCONFIRMED:PG_NO_ANSWER"), log)
    }

    @Test
    fun `a hold that is already over expires at once`() {
        val stub = start(holdFor = Duration.ofMinutes(-1))

        assertEquals("EXPIRED", result(stub))
    }
}
