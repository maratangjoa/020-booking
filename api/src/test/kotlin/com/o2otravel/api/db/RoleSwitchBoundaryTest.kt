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
}
