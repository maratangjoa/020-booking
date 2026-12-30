package com.o2otravel.api.db

import java.util.UUID
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import org.springframework.transaction.support.TransactionSynchronizationManager
import org.springframework.transaction.support.TransactionTemplate

/** The DB role a request acts as, with its statement timeout (role-level ALTER ROLE settings do not apply after SET ROLE). */
enum class DbRole(val pgRole: String, val statementTimeout: String) {
    CUSTOMER("o2o_customer_api", "5s"),
    PARTNER("o2o_partner_api", "10s"),
    ADMIN("o2o_admin_api", "30s"),
}

/** Who is acting. Partners need a tenantId (RLS isolates them by app.tenant_id). */
data class Actor(val role: DbRole, val userId: UUID, val tenantId: UUID? = null) {
    init {
        require(role != DbRole.PARTNER || tenantId != null) { "partner actor needs a tenantId" }
    }
}

/**
 * The one place that sets the RLS context. The login role (o2o_app) owns nothing, so every query must
 * run inside [run]. The settings are transaction-local and vanish on commit or rollback, so a pooled
 * connection never carries one request's identity into the next.
 */
/** Too many public catalog reads at once; answered 503 so anonymous load cannot hold every DB connection. */
class CatalogBusyException : RuntimeException("catalog read limit reached")

@Component
class ActorTransactions(
    private val tx: TransactionTemplate,
    private val jdbc: JdbcClient,
    // Bulkhead: anonymous catalog reads may use only part of the pool, so login and bookings keep connections.
    @Value("\${catalog.max-concurrent-reads:3}") catalogReadPermits: Int = 3,
) {
    private val catalogReads = Semaphore(catalogReadPermits)

    fun <T> run(actor: Actor, block: () -> T): T =
        inContext(actor.role.pgRole, actor.role.statementTimeout, actor.userId.toString(), actor.tenantId?.toString().orEmpty(), block)

    /**
     * Login-time identity lookup as o2o_auth_api, before any app user id is known (docs/09 A5).
     * Only the auth package may call this (RoleSwitchBoundaryTest).
     */
    fun <T> runAsAuthResolver(block: () -> T): T = inContext(AUTH_ROLE, AUTH_TIMEOUT, "", "", block)

    /**
     * Public catalog reads as o2o_catalog_api, signed in or not (docs/10 A2-1): the role can see only listed
     * stays, so a logic bug in search cannot reach users or bookings. It is not an SQL-injection boundary
     * (o2o_app may still switch roles); bind parameters are. Only the catalog package may call this.
     * At most `catalog.max-concurrent-reads` run at once; others wait briefly, then get [CatalogBusyException].
     */
    fun <T> readCatalog(block: () -> T): T {
        if (!catalogReads.tryAcquire(CATALOG_WAIT_MS, TimeUnit.MILLISECONDS)) throw CatalogBusyException()
        try {
            return inContext(CATALOG_ROLE, CATALOG_TIMEOUT, "", "", block)
        } finally {
            catalogReads.release()
        }
    }

    /**
     * System steps of the booking saga as o2o_worker (docs/11 A2-3): pricing, inventory holds, payment state and the
     * ledger, which the customer role has no grant for. Only the booking package may call this (RoleSwitchBoundaryTest).
     */
    fun <T> runAsWorker(block: () -> T): T = inContext(WORKER_ROLE, WORKER_TIMEOUT, "", "", block)

    // execute() is typed nullable; the cast only restores T (block's own null stays null).
    @Suppress("UNCHECKED_CAST")
    private fun <T> inContext(role: String, timeout: String, user: String, tenant: String, block: () -> T): T {
        // Joining an outer transaction would overwrite its role and leave ours in place after we return.
        check(!TransactionSynchronizationManager.isActualTransactionActive()) { "ActorTransactions.run must not be nested in a transaction" }
        return tx.execute {
            jdbc.sql(
                """select set_config('role', :role, true), set_config('statement_timeout', :timeout, true),
                          set_config('app.user_id', :user, true), set_config('app.tenant_id', :tenant, true)""",
            )
                .param("role", role)
                .param("timeout", timeout)
                .param("user", user)
                .param("tenant", tenant)
                .query().singleRow()
            block()
        } as T
    }

    private companion object {
        const val AUTH_ROLE = "o2o_auth_api"
        const val AUTH_TIMEOUT = "5s"
        const val CATALOG_ROLE = "o2o_catalog_api"
        const val CATALOG_TIMEOUT = "3s"
        const val CATALOG_WAIT_MS = 500L
        const val WORKER_ROLE = "o2o_worker"
        const val WORKER_TIMEOUT = "10s"
    }
}
