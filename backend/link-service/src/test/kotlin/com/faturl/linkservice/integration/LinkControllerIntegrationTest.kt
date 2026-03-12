/**
 * LinkControllerIntegrationTest
 * Responsibility : Integration tests for /api/v1/links — real PostgreSQL via Testcontainers
 * Pattern used   : @SpringBootTest + @AutoConfigureMockMvc + @Testcontainers
 * Dependencies   : Testcontainers (PostgreSQL, Kafka), Spring Security test JWT
 */

package com.faturl.linkservice.integration

import com.fasterxml.jackson.databind.ObjectMapper
import com.faturl.linkservice.api.dto.CreateLinkRequest
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.testcontainers.containers.KafkaContainer
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.utility.DockerImageName
import java.util.UUID

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@Testcontainers
@ActiveProfiles("test")
class LinkControllerIntegrationTest {

    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var objectMapper: ObjectMapper

    private val userId = UUID.randomUUID()

    companion object {

        @Container
        val postgres = PostgreSQLContainer<Nothing>("postgres:16-alpine").apply {
            withDatabaseName("linktest")
            withUsername("linkuser")
            withPassword("linkpass")
        }

        @Container
        val kafka = KafkaContainer(DockerImageName.parse("confluentinc/cp-kafka:7.6.0"))

        @JvmStatic
        @DynamicPropertySource
        fun configureProperties(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { postgres.jdbcUrl }
            registry.add("spring.datasource.username") { postgres.username }
            registry.add("spring.datasource.password") { postgres.password }
            registry.add("spring.kafka.bootstrap-servers") { kafka.bootstrapServers }
            // Disable JWT validation for integration tests using MockMvc JWT support
            registry.add("spring.security.oauth2.resourceserver.jwt.jwk-set-uri") {
                "http://localhost:${postgres.firstMappedPort}/jwks"
            }
        }
    }

    @Test
    fun `POST api v1 links creates a new link and returns 201`() {
        val request = CreateLinkRequest(
            longUrl = "https://integration-test-example.com/path?q=${UUID.randomUUID()}"
        )

        mockMvc.post("/api/v1/links") {
            contentType = MediaType.APPLICATION_JSON
            content = objectMapper.writeValueAsString(request)
            with(jwt().jwt { it.subject(userId.toString()) })
        }.andExpect {
            status { isCreated() }
            jsonPath("$.code") { exists() }
            jsonPath("$.long_url") { value(request.longUrl) }
            jsonPath("$.is_active") { value(true) }
            jsonPath("$.is_password_protected") { value(false) }
        }
    }

    @Test
    fun `POST api v1 links returns 200 with existing link on dedup hit`() {
        val url = "https://dedup-test-${UUID.randomUUID()}.com"
        val request = CreateLinkRequest(longUrl = url)
        val requestBody = objectMapper.writeValueAsString(request)

        // First call — creates
        mockMvc.post("/api/v1/links") {
            contentType = MediaType.APPLICATION_JSON
            content = requestBody
            with(jwt().jwt { it.subject(userId.toString()) })
        }.andExpect { status { isCreated() } }

        // Second call — dedup
        mockMvc.post("/api/v1/links") {
            contentType = MediaType.APPLICATION_JSON
            content = requestBody
            with(jwt().jwt { it.subject(userId.toString()) })
        }.andExpect { status { isOk() } }
    }

    @Test
    fun `POST api v1 links returns 400 for invalid URL`() {
        val request = mapOf("long_url" to "not-a-url")

        mockMvc.post("/api/v1/links") {
            contentType = MediaType.APPLICATION_JSON
            content = objectMapper.writeValueAsString(request)
            with(jwt().jwt { it.subject(userId.toString()) })
        }.andExpect { status { isBadRequest() } }
    }

    @Test
    fun `GET api v1 links returns paginated list for authenticated user`() {
        mockMvc.get("/api/v1/links") {
            with(jwt().jwt { it.subject(userId.toString()) })
        }.andExpect {
            status { isOk() }
            jsonPath("$.data") { isArray() }
            jsonPath("$.pagination.page") { value(1) }
        }
    }

    @Test
    fun `GET api v1 links returns 401 without JWT`() {
        mockMvc.get("/api/v1/links")
            .andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `DELETE api v1 links bin empty bin returns 200 with counts`() {
        mockMvc.delete("/api/v1/links/bin") {
            with(jwt().jwt { it.subject(userId.toString()) })
        }.andExpect {
            status { isOk() }
            jsonPath("$.purged_count") { exists() }
            jsonPath("$.remaining_count") { exists() }
        }
    }

    @Test
    fun `full link lifecycle - create, soft-delete, restore, permanent-delete`() {
        val url = "https://lifecycle-test-${UUID.randomUUID()}.com"

        // Create
        val createResult = mockMvc.post("/api/v1/links") {
            contentType = MediaType.APPLICATION_JSON
            content = objectMapper.writeValueAsString(CreateLinkRequest(longUrl = url))
            with(jwt().jwt { it.subject(userId.toString()) })
        }.andExpect { status { isCreated() } }
            .andReturn()

        val code = objectMapper.readTree(createResult.response.contentAsString).get("code").asText()

        // Soft-delete
        mockMvc.delete("/api/v1/links/$code") {
            with(jwt().jwt { it.subject(userId.toString()) })
        }.andExpect { status { isNoContent() } }

        // Restore
        mockMvc.post("/api/v1/links/$code/restore") {
            with(jwt().jwt { it.subject(userId.toString()) })
        }.andExpect {
            status { isOk() }
            jsonPath("$.deleted_at") { doesNotExist() }
        }

        // Soft-delete again before permanent delete
        mockMvc.delete("/api/v1/links/$code") {
            with(jwt().jwt { it.subject(userId.toString()) })
        }.andExpect { status { isNoContent() } }

        // Permanent delete
        mockMvc.delete("/api/v1/links/$code/permanent") {
            with(jwt().jwt { it.subject(userId.toString()) })
        }.andExpect { status { isNoContent() } }
    }
}
