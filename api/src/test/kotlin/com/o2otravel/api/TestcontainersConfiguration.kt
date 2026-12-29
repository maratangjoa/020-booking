package com.o2otravel.api

import java.nio.file.Files
import java.nio.file.Path
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistrar
import org.testcontainers.DockerClientFactory
import org.testcontainers.containers.BindMode
import org.testcontainers.postgresql.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName
import org.testcontainers.utility.MountableFile

/** Real PostgreSQL 17 with the private db/ bootstrap + migrations. Tests using it skip when db/ or Docker is missing (CI). */
@TestConfiguration(proxyBeanMethods = false)
@Import(TestAuthConfiguration::class)
class TestcontainersConfiguration {

    @Bean
    fun postgresContainer(): PostgreSQLContainer =
        PostgreSQLContainer(DockerImageName.parse("postgres:17"))
            .withFileSystemBind(DB_DIR.resolve("bootstrap").toString(), "/bootstrap", BindMode.READ_ONLY)
            .withCopyFileToContainer(MountableFile.forClasspathResource("db/test-init.sql"), "/docker-entrypoint-initdb.d/init.sql")

    @Bean
    fun databaseProperties(pg: PostgreSQLContainer) = DynamicPropertyRegistrar { registry ->
        registry.add("spring.datasource.url") { o2oUrl(pg) }
        registry.add("spring.datasource.username") { "o2o_app" }
        registry.add("spring.datasource.password") { "test" }
        registry.add("spring.flyway.url") { o2oUrl(pg) }
        registry.add("spring.flyway.user") { "o2o_migrator" }
        registry.add("spring.flyway.password") { "test" }
        // One connection, so a context leak between transactions would be caught by RoleIsolationTest.
        registry.add("spring.datasource.hikari.maximum-pool-size") { "1" }
        registry.add("spring.flyway.locations") { "filesystem:${DB_DIR.resolve("migration")}" }
        // Fresh database: `app` is created by V1 itself, and there is nothing to baseline.
        registry.add("spring.flyway.schemas") { "flyway" }
        registry.add("spring.flyway.baseline-on-migrate") { "false" }
        registry.add("management.health.redis.enabled") { "false" }
    }

    companion object {
        val DB_DIR: Path = Path.of(System.getProperty("o2o.db-dir", "../db")).toAbsolutePath().normalize()

        fun o2oUrl(pg: PostgreSQLContainer): String = "jdbc:postgresql://${pg.host}:${pg.getMappedPort(5432)}/o2o"

        @JvmStatic
        fun dbAvailable(): Boolean =
            Files.isDirectory(DB_DIR.resolve("migration")) && DockerClientFactory.instance().isDockerAvailable
    }
}
