/**
 * AnalyticsControllerIntegrationTest
 * Responsibility : Integration tests against a real TimescaleDB via Testcontainers
 * Pattern used   : @SpringBootTest + @AutoConfigureMockMvc + @Testcontainers, real DB
 * Dependencies   : Testcontainers PostgreSQL (TimescaleDB image), MockMvc, SpringMockK
 */

package com.faturl.analyticsservice.integration

import com.faturl.analyticsservice.api.dto.BatchClicksQuery
import com.faturl.analyticsservice.domain.LinkOwner
import com.faturl.analyticsservice.repository.LinkOwnerRepository
import com.faturl.analyticsservice.service.AnalyticsService
import com.faturl.analyticsservice.api.dto.BatchClicksResponse
import com.faturl.analyticsservice.api.dto.SummaryResponse
import com.ninjasquad.springmockk.MockkBean
import io.mockk.every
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
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.utility.DockerImageName
import java.time.OffsetDateTime
import java.util.UUID

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@ActiveProfiles("test")
class AnalyticsControllerIntegrationTest {

    companion object {
        // Use TimescaleDB image which is PostgreSQL-compatible
        @Container
        @JvmStatic
        val postgres = PostgreSQLContainer(
            DockerImageName.parse("timescale/timescaledb:latest-pg16")
                .asCompatibleSubstituteFor("postgres")
        ).apply {
            withDatabaseName("analytics_test")
            withUsername("test_user")
            withPassword("test_pass")
        }

        @DynamicPropertySource
        @JvmStatic
        fun overrideProps(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url", postgres::getJdbcUrl)
            registry.add("spring.datasource.username", postgres::getUsername)
            registry.add("spring.datasource.password", postgres::getPassword)
        }
    }

    @Autowired lateinit var mockMvc: MockMvc
    @Autowired lateinit var linkOwnerRepository: LinkOwnerRepository

    @MockkBean lateinit var analyticsService: AnalyticsService

    private val userId = UUID.randomUUID()
    private val code = "abc12345"
    private val from = OffsetDateTime.now().minusDays(7)
    private val to = OffsetDateTime.now()

    @BeforeEach
    fun setup() {
        linkOwnerRepository.deleteAll()
        linkOwnerRepository.save(
            LinkOwner(code = code, userId = userId, createdAt = OffsetDateTime.now().minusDays(30))
        )
    }

    // ── GET /summary ──────────────────────────────────────────────────────────

    @Test
    fun `GET summary returns 200 for authenticated owner`() {
        val response = SummaryResponse(
            code = code,
            totalClicks = 100L,
            uniqueClicks = 60L,
            from = from,
            to = to
        )
        every {
            analyticsService.getSummary(any(), any(), any(), any())
        } returns response

        mockMvc.get("/api/v1/analytics/links/$code/summary") {
            with(jwt().jwt { j ->
                j.subject(userId.toString())
                    .claim("roles", listOf("user"))
            })
            param("from", from.toString())
            param("to", to.toString())
        }.andExpect {
            status { isOk() }
            jsonPath("$.code") { value(code) }
            jsonPath("$.total_clicks") { value(100) }
            jsonPath("$.unique_clicks") { value(60) }
        }
    }

    @Test
    fun `GET summary returns 401 without JWT`() {
        mockMvc.get("/api/v1/analytics/links/$code/summary") {
            param("from", from.toString())
            param("to", to.toString())
        }.andExpect {
            status { isUnauthorized() }
        }
    }

    @Test
    fun `GET summary returns 400 when from is after to`() {
        every { analyticsService.getSummary(any(), any(), any(), any()) } returns
            SummaryResponse(code = code, totalClicks = 0, uniqueClicks = 0, from = from, to = to)

        mockMvc.get("/api/v1/analytics/links/$code/summary") {
            with(jwt().jwt { j -> j.subject(userId.toString()) })
            param("from", to.toString())
            param("to", from.toString())
        }.andExpect {
            status { isBadRequest() }
        }
    }

    // ── POST /batch/clicks ────────────────────────────────────────────────────

    @Test
    fun `POST batch clicks returns 200 with counts`() {
        val response = BatchClicksResponse(
            results = listOf(
                com.faturl.analyticsservice.api.dto.BatchClickItem(code = code, totalClicks = 42L)
            )
        )
        every { analyticsService.getBatchClicks(any(), any()) } returns response

        mockMvc.post("/api/v1/analytics/batch/clicks") {
            with(jwt().jwt { j -> j.subject(userId.toString()) })
            contentType = MediaType.APPLICATION_JSON
            content = """{"codes":["$code"]}"""
        }.andExpect {
            status { isOk() }
            jsonPath("$.results[0].code") { value(code) }
            jsonPath("$.results[0].total_clicks") { value(42) }
        }
    }

    @Test
    fun `POST batch clicks returns 400 for empty codes list`() {
        mockMvc.post("/api/v1/analytics/batch/clicks") {
            with(jwt().jwt { j -> j.subject(userId.toString()) })
            contentType = MediaType.APPLICATION_JSON
            content = """{"codes":[]}"""
        }.andExpect {
            status { isBadRequest() }
        }
    }

    @Test
    fun `POST batch clicks returns 401 without JWT`() {
        mockMvc.post("/api/v1/analytics/batch/clicks") {
            contentType = MediaType.APPLICATION_JSON
            content = """{"codes":["$code"]}"""
        }.andExpect {
            status { isUnauthorized() }
        }
    }

    // ── Health check ──────────────────────────────────────────────────────────

    @Test
    fun `GET actuator health returns 200`() {
        mockMvc.get("/actuator/health").andExpect {
            status { isOk() }
        }
    }
}
