package com.o2otravel.api.db

import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertFailsWith
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.transaction.support.TransactionSynchronizationManager
import org.springframework.transaction.support.TransactionTemplate

/** DB-free checks; the RLS behaviour itself is in RoleIsolationTest. */
class ActorTransactionsTest {
    private val actors = ActorTransactions(TransactionTemplate(), JdbcClient.create(DriverManagerDataSource()))

    @Test
    fun `run refuses to join an outer transaction`() {
        TransactionSynchronizationManager.setActualTransactionActive(true)
        try {
            assertFailsWith<IllegalStateException> { actors.run(Actor(DbRole.CUSTOMER, UUID.randomUUID())) { 1 } }
        } finally {
            TransactionSynchronizationManager.setActualTransactionActive(false)
        }
    }

    @Test
    fun `partner actor requires a tenant`() {
        assertFailsWith<IllegalArgumentException> { Actor(DbRole.PARTNER, UUID.randomUUID()) }
    }

    @Test
    fun `catalog reads beyond the limit are refused instead of queued`() {
        val none = ActorTransactions(TransactionTemplate(), JdbcClient.create(DriverManagerDataSource()), catalogReadPermits = 0)

        assertFailsWith<CatalogBusyException> { none.readCatalog { 1 } }
    }

    @Test
    fun `a failed catalog read gives its slot back`() {
        val one = ActorTransactions(TransactionTemplate(), JdbcClient.create(DriverManagerDataSource()), catalogReadPermits = 1)
        TransactionSynchronizationManager.setActualTransactionActive(true)
        try {
            // Both fail inside the slot; if the first kept it, the second would be CatalogBusyException.
            repeat(2) { assertFailsWith<IllegalStateException> { one.readCatalog { 1 } } }
        } finally {
            TransactionSynchronizationManager.setActualTransactionActive(false)
        }
    }
}
