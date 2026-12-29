package com.o2otravel.api.catalog

import com.o2otravel.api.TestAuthConfiguration
import java.time.Clock
import java.time.LocalDate
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID
import kotlin.test.Test
import org.mockito.ArgumentMatchers
import org.mockito.BDDMockito.given
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Import
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.context.bean.override.convention.TestBean
import org.springframework.test.context.bean.override.mockito.MockitoBean
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post

/** Public stay endpoints through the real filter chain, without a database. */
@SpringBootTest(
    properties = [
        "spring.flyway.enabled=false",
        "management.health.db.enabled=false",
        "management.health.redis.enabled=false",
        "spring.datasource.url=jdbc:postgresql://127.0.0.1:1/none",
    ],
)
@AutoConfigureMockMvc
@Import(TestAuthConfiguration::class)
class StayControllerTest @Autowired constructor(private val mvc: MockMvc) {

    @MockitoBean
    lateinit var catalog: CatalogQueries

    @TestBean
    lateinit var clock: Clock

    // Mockito's any() returns null, which Kotlin's non-null parameters would reject.
    @Suppress("UNCHECKED_CAST")
    private fun <T> any(): T { ArgumentMatchers.any<T>(); return null as T }

    // 2027-01-10 15:30 UTC is already 2027-01-11 in Seoul: "today" must follow Korean dates.
    private val checkIn = LocalDate.of(2027, 1, 14)
    private val dates = "checkIn=$checkIn&checkOut=${checkIn.plusDays(2)}"

    @Test
    fun `anyone can search without signing in`() {
        given(catalog.search(any(), any())).willReturn(StayPage(emptyList(), 0, 1, 20))

        mvc.get("/api/stays/search?$dates&region=jeju").andExpect {
            status { isOk() }
            jsonPath("$.success") { value(true) }
            jsonPath("$.data.total") { value(0) }
        }
    }

    @Test
    fun `invalid search input answers 400 with our message and never queries`() {
        mvc.get("/api/stays/search?$dates&size=51").andExpect {
            status { isBadRequest() }
            jsonPath("$.error.code") { value("VALIDATION_FAILED") }
            jsonPath("$.error.message") { value("개수은(는) 1~50 사이로 골라 주세요.") }
        }
        mvc.get("/api/stays/search?checkIn=bad&checkOut=bad").andExpect { status { isBadRequest() } }
        mvc.get("/api/stays/search?$dates&sort=name").andExpect { status { isBadRequest() } }

        verifyNoInteractions(catalog)
    }

    @Test
    fun `unknown or malformed stay ids answer 404`() {
        val id = UUID.randomUUID()
        given(catalog.detail(id)).willReturn(null)
        given(catalog.offers(any(), any(), any())).willReturn(null)

        mvc.get("/api/stays/not-a-uuid").andExpect {
            status { isNotFound() }
            jsonPath("$.error.message") { value("숙소를 찾을 수 없어요.") }
        }
        mvc.get("/api/stays/$id").andExpect { status { isNotFound() } }
        mvc.get("/api/stays/$id/offers?$dates").andExpect { status { isNotFound() } }
    }

    @Test
    fun `list passes parsed filters and the Seoul date`() {
        given(catalog.list(any(), any())).willReturn(emptyList())

        mvc.get("/api/stays?domestic=true&breakfast=1&size=8").andExpect { status { isOk() } }

        verify(catalog).list(StayListRequest(null, null, true, 8, freeCancel = false, breakfast = true), LocalDate.of(2027, 1, 11))
    }

    @Test
    fun `check-in uses the Korean calendar day and unknown flags are rejected`() {
        mvc.get("/api/stays/search?checkIn=2027-01-10&checkOut=2027-01-12").andExpect {
            status { isBadRequest() }
            jsonPath("$.error.message") { value("체크인은 오늘 이후로 골라 주세요.") }
        }
        mvc.get("/api/stays?domestic=maybe").andExpect { status { isBadRequest() } }
    }

    @Test
    fun `only reads are public`() {
        mvc.post("/api/stays") { with(csrf()) }.andExpect { status { isUnauthorized() } }
    }

    companion object {
        @JvmStatic
        fun clock(): Clock = Clock.fixed(Instant.parse("2027-01-10T15:30:00Z"), ZoneOffset.UTC)
    }
}
