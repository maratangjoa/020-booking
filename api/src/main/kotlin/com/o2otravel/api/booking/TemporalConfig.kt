package com.o2otravel.api.booking

import com.fasterxml.jackson.databind.DeserializationFeature
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import io.temporal.client.WorkflowClient
import io.temporal.client.WorkflowClientOptions
import io.temporal.common.converter.DataConverter
import io.temporal.common.converter.DefaultDataConverter
import io.temporal.common.converter.JacksonJsonPayloadConverter
import io.temporal.serviceclient.WorkflowServiceStubs
import io.temporal.serviceclient.WorkflowServiceStubsOptions
import io.temporal.worker.WorkerFactory
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.SmartLifecycle
import org.springframework.context.annotation.Configuration

/**
 * Temporal client and the in-process worker (docs/11 A2-2). The stubs connect lazily and the worker starts in the
 * background, so the api starts even when Temporal is down; booking creation then answers 503.
 */
@Configuration(proxyBeanMethods = false)
class TemporalConfig {

    @Bean(destroyMethod = "shutdown")
    fun temporalStubs(@Value("\${temporal.target:127.0.0.1:7233}") target: String): WorkflowServiceStubs =
        WorkflowServiceStubs.newServiceStubs(WorkflowServiceStubsOptions.newBuilder().setTarget(target).build())

    @Bean
    fun workflowClient(stubs: WorkflowServiceStubs, @Value("\${temporal.namespace:o2o}") namespace: String): WorkflowClient =
        WorkflowClient.newInstance(stubs, WorkflowClientOptions.newBuilder().setNamespace(namespace).setDataConverter(dataConverter()).build())

    @Bean
    @ConditionalOnProperty("o2o.temporal.worker-enabled", havingValue = "true", matchIfMissing = true)
    fun bookingWorker(client: WorkflowClient, payments: PaymentActivities, bookings: BookingActivities): BookingWorker =
        BookingWorker {
            WorkerFactory.newInstance(client).apply {
                newWorker(BOOKING_TASK_QUEUE).apply {
                    registerWorkflowImplementationTypes(BookingWorkflowImpl::class.java)
                    registerActivitiesImplementations(payments, bookings)
                }
            }
        }

    /**
     * Starts the worker in the background and retries until Temporal answers, so the api boots (and serves search)
     * while Temporal is down. On shutdown, running activities (a PG call in flight) get time to finish.
     */
    class BookingWorker(private val build: () -> WorkerFactory) : SmartLifecycle {
        @Volatile private var factory: WorkerFactory? = null
        @Volatile private var running = false
        private val starter = Executors.newSingleThreadScheduledExecutor { Thread(it, "booking-worker-start").apply { isDaemon = true } }

        override fun start() {
            running = true
            starter.execute(::tryStart)
        }

        private fun tryStart() {
            if (!running) return
            val candidate = build()
            try {
                candidate.start()
                factory = candidate
                log.info("booking worker started")
            } catch (e: Exception) {
                log.warn("temporal unavailable ({}: {}); booking worker retries in {}s", e.javaClass.simpleName, e.message, START_RETRY_SECONDS)
                starter.schedule(::tryStart, START_RETRY_SECONDS, TimeUnit.SECONDS)
                candidate.shutdownNow()
            }
        }

        override fun stop() {
            running = false
            starter.shutdownNow()
            factory?.let {
                it.shutdown()
                it.awaitTermination(SHUTDOWN_GRACE_SECONDS, TimeUnit.SECONDS)
            }
        }

        override fun isRunning() = running
    }

    companion object {
        private const val SHUTDOWN_GRACE_SECONDS = 30L
        private const val START_RETRY_SECONDS = 5L
        private val log = LoggerFactory.getLogger(TemporalConfig::class.java)

        /** Kotlin data classes as workflow arguments; unknown fields are ignored so old histories still replay. */
        fun dataConverter(): DataConverter = DefaultDataConverter.newDefaultInstance().withPayloadConverterOverrides(
            JacksonJsonPayloadConverter(ObjectMapper().registerKotlinModule().configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false)),
        )
    }
}
