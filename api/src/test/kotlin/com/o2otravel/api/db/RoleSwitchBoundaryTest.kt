package com.o2otravel.api.db

import java.nio.file.Files
import java.nio.file.Path
import kotlin.io.path.isRegularFile
import kotlin.io.path.readText
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * o2o_app may switch into any API role, so isolation holds only if role and context are set in one place.
 * Fails if any other main source switches role or sets session settings directly.
 */
class RoleSwitchBoundaryTest {
    private val allowed = Path.of("src/main/kotlin/com/o2otravel/api/db/ActorTransactions.kt")
    private val forbidden = Regex("""set_config|\bset\s+(local\s+|session\s+)?role\b|\breset\s+role\b|\bset\s+session\s+authorization\b""", RegexOption.IGNORE_CASE)

    @Test
    fun `only ActorTransactions switches role or sets the RLS context`() {
        val offenders = Files.walk(Path.of("src/main")).use { paths ->
            paths.filter { it.isRegularFile() && it.normalize() != allowed.normalize() && forbidden.containsMatchIn(it.readText()) }
                .map { it.toString() }.toList()
        }

        assertEquals(emptyList(), offenders)
    }

    @Test
    fun `only auth builds actors or opens the login-time auth role`() {
        // An Actor decides which rows a query may touch, so it must come from the session identity, never request input.
        val actorSites = sourcesMatching(Regex("""\bActor\(""")) { !it.startsWith(main.resolve("db")) && !it.startsWith(main.resolve("auth")) }
        val resolverSites = sourcesMatching(Regex("""runAsAuthResolver""")) { !it.startsWith(main.resolve("auth")) && it.normalize() != allowed.normalize() }

        assertEquals(emptyList(), actorSites)
        assertEquals(emptyList(), resolverSites)
    }

    @Test
    fun `only the catalog opens the public catalog role`() {
        // The catalog role carries no user context, so only anonymous read-only catalog code may use it.
        val sites = sourcesMatching(Regex("""readCatalog""")) { !it.startsWith(main.resolve("catalog")) && it.normalize() != allowed.normalize() }

        assertEquals(emptyList(), sites)
    }

    @Test
    fun `only booking opens the worker role`() {
        // The worker role carries no user context and may write money and inventory, so only the booking saga may use it.
        val sites = sourcesMatching(Regex("""runAsWorker""")) { !it.startsWith(main.resolve("booking")) && it.normalize() != allowed.normalize() }

        assertEquals(emptyList(), sites)
    }

    private val main = Path.of("src/main/kotlin/com/o2otravel/api")

    private fun sourcesMatching(pattern: Regex, outside: (Path) -> Boolean): List<String> = Files.walk(Path.of("src/main")).use { paths ->
        paths.filter { it.isRegularFile() && outside(it) && pattern.containsMatchIn(it.readText()) }.map { it.toString() }.toList()
    }
}
