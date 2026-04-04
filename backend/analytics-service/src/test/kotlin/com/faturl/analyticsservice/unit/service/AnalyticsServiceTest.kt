/**
 * AnalyticsServiceTest
 * Responsibility : Unit tests for AnalyticsServiceImpl — mocks all dependencies
 * Pattern used   : MockK table-driven unit tests, every endpoint and error branch covered
 * Dependencies   : MockK, JUnit 5
 */

package com.faturl.analyticsservice.unit.service

import com.faturl.analyticsservice.api.dto.AnalyticsRangeQuery
import com.faturl.analyticsservice.api.dto.Granularity
import com.faturl.analyticsservice.domain.LinkOwner
import com.faturl.analyticsservice.exception.ForbiddenException
import com.faturl.analyticsservice.exception.NotFoundException
import com.faturl.analyticsservice.repository.BatchClickProjection
import com.faturl.analyticsservice.repository.BrowserProjection
import com.faturl.analyticsservice.repository.ClickEventRepository
import com.faturl.analyticsservice.repository.CountryProjection
import com.faturl.analyticsservice.repository.DeviceTypeProjection
import com.faturl.analyticsservice.repository.LinkClickTotalRepository
import com.faturl.analyticsservice.repository.LocationProjection
import com.faturl.analyticsservice.repository.OsProjection
import com.faturl.analyticsservice.repository.ReferrerProjection
import com.faturl.analyticsservice.repository.ReferrerDetailProjection
import com.faturl.analyticsservice.repository.SummaryProjection
import com.faturl.analyticsservice.repository.TimeseriesProjection
import com.faturl.analyticsservice.repository.UTMProjection
import com.faturl.analyticsservice.service.AnalyticsServiceImpl
import com.faturl.analyticsservice.service.OwnershipValidator
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

class AnalyticsServiceTest {

    private val clickEventRepository = mockk<ClickEventRepository>()
    private val linkClickTotalRepository = mockk<LinkClickTotalRepository>()
    private val ownershipValidator = mockk<OwnershipValidator>()

    private val sut = AnalyticsServiceImpl(
        clickEventRepository, linkClickTotalRepository, ownershipValidator
    )

    private val userId = UUID.randomUUID()
    private val code = "abc12345"
    private val token = "Bearer test-token"
    private val now = OffsetDateTime.now()
    private val yesterday = now.minusDays(1)
    private val owner = LinkOwner(code = code, userId = userId, createdAt = yesterday)
    private val query = AnalyticsRangeQuery(from = yesterday, to = now)

    // ── getSummary ────────────────────────────────────────────────────────────

    @Test
    fun `getSummary returns correct aggregates`() {
        val summaryProjection = mockk<SummaryProjection> {
            every { getTotalClicks() } returns 100L
            every { getUniqueClicks() } returns 60L
        }
        val topReferrer = mockk<ReferrerProjection> {
            every { getReferrer() } returns "https://google.com"
            every { getClicks() } returns 40L
        }
        val topCountry = mockk<CountryProjection> {
            every { getCountry() } returns "US"
            every { getClicks() } returns 25L
        }
        val topDevice = mockk<DeviceTypeProjection> {
            every { getDeviceType() } returns "desktop"
            every { getClicks() } returns 20L
        }
        every { ownershipValidator.validate(code, userId, token) } returns owner
        every { clickEventRepository.findSummary(code, yesterday, now) } returns summaryProjection
        every { clickEventRepository.findTopReferrers(code, yesterday, now) } returns listOf(topReferrer)
        every { clickEventRepository.findTopCountries(code, yesterday, now) } returns listOf(topCountry)
        every { clickEventRepository.findTopDeviceTypes(code, yesterday, now) } returns listOf(topDevice)

        val result = sut.getSummary(code, query, userId, token)

        assertEquals(100L, result.totalClicks)
        assertEquals(60L, result.uniqueClicks)
        assertEquals(code, result.code)
        assertEquals("https://google.com", result.topReferrers[0].referrer)
        assertEquals("US", result.topCountries[0].country)
        assertEquals("desktop", result.topDevices[0].deviceType)
    }

    @Test
    fun `getSummary propagates NotFoundException from validator`() {
        every { ownershipValidator.validate(code, userId, token) } throws NotFoundException("Link not found: $code")

        assertThrows<NotFoundException> {
            sut.getSummary(code, query, userId, token)
        }
    }

    @Test
    fun `getSummary propagates ForbiddenException for binned link`() {
        every { ownershipValidator.validate(code, userId, token) } throws ForbiddenException("Link is in the recycle bin.")

        assertThrows<ForbiddenException> {
            sut.getSummary(code, query, userId, token)
        }
    }

    // ── getTimeseries ─────────────────────────────────────────────────────────

    @Test
    fun `getTimeseries returns buckets for daily granularity`() {
        val bucketInstant = Instant.parse("2026-03-13T00:00:00Z")
        val bucket = mockk<TimeseriesProjection> {
            every { getBucket() } returns bucketInstant
            every { getTotalClicks() } returns 25L
            every { getUniqueClicks() } returns 15L
        }
        every { ownershipValidator.validate(code, userId, token) } returns owner
        every {
            clickEventRepository.findTimeseries(code, yesterday, now, "1 day")
        } returns listOf(bucket)

        val result = sut.getTimeseries(code, query, userId, token)

        assertEquals(1, result.data.size)
        assertEquals(25L, result.data[0].totalClicks)
        assertEquals(bucketInstant.atOffset(ZoneOffset.UTC), result.data[0].bucket)
        assertEquals(Granularity.DAILY, result.granularity)
    }

    // ── getReferrers ──────────────────────────────────────────────────────────

    @Test
    fun `getReferrers returns referrer breakdown`() {
        val ref = mockk<ReferrerDetailProjection> {
            every { getReferrer() } returns "https://google.com"
            every { getTotalClicks() } returns 40L
            every { getUniqueClicks() } returns 30L
        }
        every { ownershipValidator.validate(code, userId, token) } returns owner
        every { clickEventRepository.findReferrers(code, yesterday, now) } returns listOf(ref)

        val result = sut.getReferrers(code, query, userId, token)

        assertEquals(1, result.referrers.size)
        assertEquals("https://google.com", result.referrers[0].referrer)
    }

    // ── getLocations ──────────────────────────────────────────────────────────

    @Test
    fun `getLocations returns location breakdown`() {
        val loc = mockk<LocationProjection> {
            every { getCountry() } returns "US"
            every { getCity() } returns "San Francisco"
            every { getClicks() } returns 20L
        }
        every { ownershipValidator.validate(code, userId, token) } returns owner
        every { clickEventRepository.findLocations(code, yesterday, now) } returns listOf(loc)

        val result = sut.getLocations(code, query, userId, token)

        assertEquals(1, result.countries.size)
        assertEquals("US", result.countries[0].country)
        assertEquals("San Francisco", result.countries[0].cities[0].city)
    }

    // ── getDevices ────────────────────────────────────────────────────────────

    @Test
    fun `getDevices returns device breakdown`() {
        val deviceType = mockk<DeviceTypeProjection> {
            every { getDeviceType() } returns "desktop"
            every { getClicks() } returns 80L
        }
        val browser = mockk<BrowserProjection> {
            every { getBrowser() } returns "Chrome"
            every { getClicks() } returns 70L
        }
        val os = mockk<OsProjection> {
            every { getOs() } returns "Windows"
            every { getClicks() } returns 75L
        }
        every { ownershipValidator.validate(code, userId, token) } returns owner
        every { clickEventRepository.findTopDeviceTypes(code, yesterday, now) } returns listOf(deviceType)
        every { clickEventRepository.findBrowsers(code, yesterday, now) } returns listOf(browser)
        every { clickEventRepository.findOperatingSystems(code, yesterday, now) } returns listOf(os)

        val result = sut.getDevices(code, query, userId, token)

        assertEquals("desktop", result.deviceTypes[0].deviceType)
        assertEquals("Chrome", result.browsers[0].browser)
        assertEquals("Windows", result.operatingSystems[0].os)
    }

    // ── getUTM ────────────────────────────────────────────────────────────────

    @Test
    fun `getUTM returns UTM campaign data`() {
        val utm = mockk<UTMProjection> {
            every { getUtmSource() } returns "newsletter"
            every { getUtmMedium() } returns "email"
            every { getUtmCampaign() } returns "spring_sale"
            every { getTotalClicks() } returns 55L
            every { getUniqueClicks() } returns 40L
        }
        every { ownershipValidator.validate(code, userId, token) } returns owner
        every { clickEventRepository.findUTMCampaigns(code, yesterday, now) } returns listOf(utm)

        val result = sut.getUTM(code, query, userId, token)

        assertEquals(1, result.campaigns.size)
        assertEquals("newsletter", result.campaigns[0].utmSource)
    }

    // ── getBatchClicks ────────────────────────────────────────────────────────

    @Test
    fun `getBatchClicks returns click counts for owned links`() {
        val item = mockk<BatchClickProjection> {
            every { getCode() } returns code
            every { getTotalClicks() } returns 120L
        }
        every { linkClickTotalRepository.findBatchClicksForOwner(listOf(code), userId) } returns listOf(item)

        val result = sut.getBatchClicks(listOf(code), userId)

        assertEquals(1, result.clickCounts.size)
        assertEquals(120L, result.clickCounts[code]?.total)
    }

    @Test
    fun `getBatchClicks returns empty list when no owned codes match`() {
        every {
            linkClickTotalRepository.findBatchClicksForOwner(listOf("xxxxxxxx"), userId)
        } returns emptyList()

        val result = sut.getBatchClicks(listOf("xxxxxxxx"), userId)

        assertEquals(0, result.clickCounts.size)
    }

    // ── ownership validation ──────────────────────────────────────────────────

    @Test
    fun `getSummary throws ForbiddenException when different user requests link`() {
        every {
            ownershipValidator.validate(code, userId, token)
        } throws ForbiddenException("You do not own this link.")

        assertThrows<ForbiddenException> {
            sut.getSummary(code, query, userId, token)
        }
        verify(exactly = 0) { clickEventRepository.findSummary(any(), any(), any()) }
    }
}
