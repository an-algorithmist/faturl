/**
 * AnalyticsControllerIntegrationTest
 * Responsibility : Integration tests against a real TimescaleDB via Testcontainers
 * Pattern used   : @SpringBootTest + @AutoConfigureMockMvc + @Testcontainers, real DB
 * Dependencies   : Testcontainers PostgreSQL (TimescaleDB image), MockMvc, SpringMockK
 */

package com.faturl.analyticsservice.integration

import com.faturl.analyticsservice.api.dto.BatchClicksResponse
import com.faturl.analyticsservice.api.dto.ClickCountEntry
import com.faturl.analyticsservice.api.dto.SummaryPeriod
import com.faturl.analyticsservice.api.dto.SummaryResponse
import com.faturl.analyticsservice.api.dto.TopCountryItem
import com.faturl.analyticsservice.api.dto.TopDeviceItem
import com.faturl.analyticsservice.api.dto.TopReferrerItem
import com.faturl.analyticsservice.domain.LinkOwner
import com.faturl.analyticsservice.repository.LinkOwnerRepository
import com.faturl.analyticsservice.service.AnalyticsService
import com.ninjasquad.springmockk.MockkBean
import io.mockk.every
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.kafka.test.context.EmbeddedKafka
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.utility.DockerImageName
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.UUID

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@EmbeddedKafka(partitions = 1, topics = ["link.clicked", "link.lifecycle"])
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
    private val fromDate = LocalDate.now().minusDays(7)
    private val toDate = LocalDate.now()
    private val from = fromDate.atStartOfDay().atOffset(ZoneOffset.UTC)
    private val to = toDate.atTime(23, 59, 59).atOffset(ZoneOffset.UTC)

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
            period = SummaryPeriod(from = from, to = to),
            totalClicks = 100L,
            uniqueClicks = 60L,
            topReferrers = listOf(TopReferrerItem(referrer = "https://google.com", clicks = 25L)),
            topCountries = listOf(TopCountryItem(country = "US", clicks = 20L)),
            topDevices = listOf(TopDeviceItem(deviceType = "desktop", clicks = 18L))
        )
        every {
            analyticsService.getSummary(any(), any(), any(), any())
        } returns response

        mockMvc.get("/api/v1/analytics/links/$code/summary") {
            with(jwt().jwt { j ->
                j.subject(userId.toString())
                    .claim("roles", listOf("user"))
            })
            param("from", fromDate.toString())
            param("to", toDate.toString())
        }.andExpect {
            status { isOk() }
            jsonPath("$.code") { value(code) }
            jsonPath("$.total_clicks") { value(100) }
            jsonPath("$.unique_clicks") { value(60) }
            jsonPath("$.period.from") { value(from.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)) }
            jsonPath("$.period.to") { value(to.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)) }
            jsonPath("$.top_referrers[0].referrer") { value("https://google.com") }
        }
    }

    @Test
    fun `GET summary returns 401 without JWT`() {
        mockMvc.get("/api/v1/analytics/links/$code/summary") {
            param("from", fromDate.toString())
            param("to", toDate.toString())
        }.andExpect {
            status { isUnauthorized() }
        }
    }

    @Test
    fun `GET summary returns 400 when from is after to`() {
        mockMvc.get("/api/v1/analytics/links/$code/summary") {
            with(jwt().jwt { j -> j.subject(userId.toString()) })
            param("from", toDate.toString())
            param("to", fromDate.toString())
        }.andExpect {
            status { isBadRequest() }
        }
    }

    // ── GET /batch/clicks ─────────────────────────────────────────────────────

    @Test
    fun `GET batch clicks returns 200 with counts`() {
        val response = BatchClicksResponse(
            clickCounts = mapOf(code to ClickCountEntry(total = 42L))
        )
        every { analyticsService.getBatchClicks(any(), any()) } returns response

        mockMvc.get("/api/v1/analytics/batch/clicks") {
            with(jwt().jwt { j -> j.subject(userId.toString()) })
            param("codes", code)
        }.andExpect {
            status { isOk() }
            jsonPath("$.click_counts.$code.total") { value(42) }
        }
    }

    @Test
    fun `GET batch clicks returns 400 for empty codes list`() {
        mockMvc.get("/api/v1/analytics/batch/clicks") {
            with(jwt().jwt { j -> j.subject(userId.toString()) })
            param("codes", "   ")
        }.andExpect {
            status { isBadRequest() }
        }
    }

    @Test
    fun `GET batch clicks returns 401 without JWT`() {
        mockMvc.get("/api/v1/analytics/batch/clicks") {
            param("codes", code)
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
