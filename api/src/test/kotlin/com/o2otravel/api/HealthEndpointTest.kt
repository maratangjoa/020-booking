package com.o2otravel.api

import kotlin.test.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get

/** Starts the full app without a database, Keycloak or Valkey (all connect lazily), so it also runs in CI. */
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
class HealthEndpointTest @Autowired constructor(private val mvc: MockMvc) {

    @Test
    fun `health is public and UP`() {
        mvc.get("/actuator/health").andExpect {
            status { isOk() }
            jsonPath("$.status") { value("UP") }
            jsonPath("$.components") { doesNotExist() }
        }
    }

    @Test
    fun `everything else needs a session`() {
        mvc.get("/actuator/env").andExpect { status { isUnauthorized() } }
        mvc.get("/").andExpect { status { isUnauthorized() } }
    }
}
