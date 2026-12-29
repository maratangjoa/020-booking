package com.o2otravel.api.db

import java.util.UUID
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
@Component
class ActorTransactions(private val tx: TransactionTemplate, private val jdbc: JdbcClient) {

    fun <T> run(actor: Actor, block: () -> T): T =
        inContext(actor.role.pgRole, actor.role.statementTimeout, actor.userId.toString(), actor.tenantId?.toString().orEmpty(), block)

    /**
     * Login-time identity lookup as o2o_auth_api, before any app user id is known (docs/09 A5).
     * Only the auth package may call this (RoleSwitchBoundaryTest).
     */
    fun <T> runAsAuthResolver(block: () -> T): T = inContext(AUTH_ROLE, AUTH_TIMEOUT, "", "", block)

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
    }
}
