/**
 * AnalyticsServiceImpl
 * Responsibility : Execute analytics queries — ownership validated before every call
 * Pattern used   : Service layer — delegates to repositories, maps projections to DTOs
 * Dependencies   : ClickEventRepository, LinkClickTotalRepository, OwnershipValidator
 */

package com.faturl.analyticsservice.service

import com.faturl.analyticsservice.api.dto.AnalyticsRangeQuery
import com.faturl.analyticsservice.api.dto.BatchClicksResponse
import com.faturl.analyticsservice.api.dto.BrowserRow
import com.faturl.analyticsservice.api.dto.CityRow
import com.faturl.analyticsservice.api.dto.ClickCountEntry
import com.faturl.analyticsservice.api.dto.CountryRow
import com.faturl.analyticsservice.api.dto.DeviceTypeRow
import com.faturl.analyticsservice.api.dto.DevicesResponse
import com.faturl.analyticsservice.api.dto.LocationsResponse
import com.faturl.analyticsservice.api.dto.OsRow
import com.faturl.analyticsservice.api.dto.ReferrerRow
import com.faturl.analyticsservice.api.dto.ReferrersResponse
import com.faturl.analyticsservice.api.dto.SummaryPeriod
import com.faturl.analyticsservice.api.dto.SummaryResponse
import com.faturl.analyticsservice.api.dto.TimestampBucket
import com.faturl.analyticsservice.api.dto.TimeseriesResponse
import com.faturl.analyticsservice.api.dto.TopCountryItem
import com.faturl.analyticsservice.api.dto.TopDeviceItem
import com.faturl.analyticsservice.api.dto.TopReferrerItem
import com.faturl.analyticsservice.api.dto.UTMRow
import com.faturl.analyticsservice.api.dto.UTMResponse
import com.faturl.analyticsservice.repository.ClickEventRepository
import com.faturl.analyticsservice.repository.LinkClickTotalRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.time.ZoneOffset
import java.util.UUID

@Service
class AnalyticsServiceImpl(
    private val clickEventRepository: ClickEventRepository,
    private val linkClickTotalRepository: LinkClickTotalRepository,
    private val ownershipValidator: OwnershipValidator
) : AnalyticsService {

    private val log = LoggerFactory.getLogger(javaClass)

    override fun getSummary(
        code: String,
        query: AnalyticsRangeQuery,
        userId: UUID,
        bearerToken: String
    ): SummaryResponse {
        ownershipValidator.validate(code, userId, bearerToken)

        val projection = clickEventRepository.findSummary(code, query.from, query.to)
        val topReferrers = clickEventRepository.findTopReferrers(code, query.from, query.to)
            .map { TopReferrerItem(referrer = it.getReferrer(), clicks = it.getClicks()) }
        val topCountries = clickEventRepository.findTopCountries(code, query.from, query.to)
            .map { TopCountryItem(country = it.getCountry(), clicks = it.getClicks()) }
        val topDevices = clickEventRepository.findTopDeviceTypes(code, query.from, query.to)
            .map { TopDeviceItem(deviceType = it.getDeviceType(), clicks = it.getClicks()) }

        return SummaryResponse(
            code = code,
            period = SummaryPeriod(from = query.from, to = query.to),
            totalClicks = projection.getTotalClicks(),
            uniqueClicks = projection.getUniqueClicks(),
            topReferrers = topReferrers,
            topCountries = topCountries,
            topDevices = topDevices
        )
    }

    override fun getTimeseries(
        code: String,
        query: AnalyticsRangeQuery,
        userId: UUID,
        bearerToken: String
    ): TimeseriesResponse {
        ownershipValidator.validate(code, userId, bearerToken)
        val buckets = clickEventRepository.findTimeseries(
            code, query.from, query.to, query.intervalExpression
        ).map { p ->
            TimestampBucket(
                bucket = p.getBucket().atOffset(ZoneOffset.UTC),
                totalClicks = p.getTotalClicks(),
                uniqueClicks = p.getUniqueClicks()
            )
        }
        return TimeseriesResponse(
            code = code,
            granularity = query.granularity,
            from = query.from,
            to = query.to,
            data = buckets
        )
    }

    override fun getReferrers(
        code: String,
        query: AnalyticsRangeQuery,
        userId: UUID,
        bearerToken: String
    ): ReferrersResponse {
        ownershipValidator.validate(code, userId, bearerToken)
        val rows = clickEventRepository.findReferrers(code, query.from, query.to).map { p ->
            ReferrerRow(
                referrer = p.getReferrer(),
                totalClicks = p.getTotalClicks(),
                uniqueClicks = p.getUniqueClicks()
            )
        }
        return ReferrersResponse(code = code, from = query.from, to = query.to, referrers = rows)
    }

    override fun getLocations(
        code: String,
        query: AnalyticsRangeQuery,
        userId: UUID,
        bearerToken: String
    ): LocationsResponse {
        ownershipValidator.validate(code, userId, bearerToken)

        // Group flat (country, city, clicks) rows into the nested country → cities shape.
        val grouped = clickEventRepository.findLocations(code, query.from, query.to)
            .groupBy { it.getCountry() }
            .map { (country, rows) ->
                CountryRow(
                    country = country,
                    totalClicks = rows.sumOf { it.getClicks() },
                    cities = rows.map { CityRow(city = it.getCity(), clicks = it.getClicks()) }
                )
            }
            .sortedByDescending { it.totalClicks }

        return LocationsResponse(code = code, from = query.from, to = query.to, countries = grouped)
    }

    override fun getDevices(
        code: String,
        query: AnalyticsRangeQuery,
        userId: UUID,
        bearerToken: String
    ): DevicesResponse {
        ownershipValidator.validate(code, userId, bearerToken)
        val deviceTypes = clickEventRepository.findTopDeviceTypes(code, query.from, query.to)
            .map { DeviceTypeRow(deviceType = it.getDeviceType(), clicks = it.getClicks()) }
        val browsers = clickEventRepository.findBrowsers(code, query.from, query.to)
            .map { BrowserRow(browser = it.getBrowser(), clicks = it.getClicks()) }
        val operatingSystems = clickEventRepository.findOperatingSystems(code, query.from, query.to)
            .map { OsRow(os = it.getOs(), clicks = it.getClicks()) }
        return DevicesResponse(
            code = code,
            from = query.from,
            to = query.to,
            deviceTypes = deviceTypes,
            browsers = browsers,
            operatingSystems = operatingSystems
        )
    }

    override fun getUTM(
        code: String,
        query: AnalyticsRangeQuery,
        userId: UUID,
        bearerToken: String
    ): UTMResponse {
        ownershipValidator.validate(code, userId, bearerToken)
        val campaigns = clickEventRepository.findUTMCampaigns(code, query.from, query.to).map { p ->
            UTMRow(
                utmSource = p.getUtmSource(),
                utmMedium = p.getUtmMedium(),
                utmCampaign = p.getUtmCampaign(),
                totalClicks = p.getTotalClicks(),
                uniqueClicks = p.getUniqueClicks()
            )
        }
        return UTMResponse(code = code, from = query.from, to = query.to, campaigns = campaigns)
    }

    override fun getBatchClicks(codes: List<String>, userId: UUID): BatchClicksResponse {
        val clickCounts = linkClickTotalRepository.findBatchClicksForOwner(codes, userId)
            .associate { it.getCode() to ClickCountEntry(total = it.getTotalClicks() ?: 0L) }
        return BatchClicksResponse(clickCounts = clickCounts)
    }

}
