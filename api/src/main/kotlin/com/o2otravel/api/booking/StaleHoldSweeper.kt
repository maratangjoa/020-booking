package com.o2otravel.api.booking

import io.temporal.client.WorkflowClient
import io.temporal.client.WorkflowNotFoundException
import java.time.Duration
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

/**
 * Safety net for holds whose saga never started (Temporal answered nothing when the booking was made): once a hold is
 * well past its expiry and Temporal says there is no workflow for it, the rooms go back. A hold whose workflow exists
 * is left to the workflow, which may still be asking the PG whether money moved.
 */
@Component
@ConditionalOnProperty("o2o.temporal.worker-enabled", havingValue = "true", matchIfMissing = true)
class StaleHoldSweeper(private val store: BookingStore, private val workflows: WorkflowClient) {

    // shortcut: every api instance sweeps; release() locks the row and skips non-HELD, so doubles are harmless. Add a
    // leader lock (ShedLock) when the sweep gets heavy.
    @Scheduled(fixedDelayString = "\${o2o.booking.sweep-interval:PT1M}", initialDelayString = "PT1M")
    fun sweep() {
        for (id in store.staleHolds(GRACE, BATCH)) {
            val stub = workflows.newUntypedWorkflowStub(BookingStore.workflowId(id))
            try {
                val status = stub.describe().status
                log.warn("hold {} is past expiry but its saga is {}; leaving it to the saga", id, status)
            } catch (e: WorkflowNotFoundException) {
                log.warn("hold {} has no saga; releasing it", id)
                store.release(id, ReleaseOutcome.NOT_STARTED, null)
            } catch (e: RuntimeException) {
                log.warn("temporal unavailable, sweep skipped", e)
                return
            }
        }
    }

    private companion object {
        val log = LoggerFactory.getLogger(StaleHoldSweeper::class.java)
        val GRACE: Duration = Duration.ofMinutes(5)
        const val BATCH = 100
    }
}
