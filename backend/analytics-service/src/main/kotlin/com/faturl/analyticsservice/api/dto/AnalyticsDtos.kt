/**
 * AnalyticsDtos
 * Responsibility : All analytics response and query DTOs
 * Pattern used   : Immutable data classes — strict input/output separation
 * Dependencies   : Jackson, Jakarta Validation
 */

package com.faturl.analyticsservice.api.dto

import com.fasterxml.jackson.annotation.JsonProperty
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.OffsetDateTime

// ── Query parameters ──────────────────────────────────────────────────────────

data class AnalyticsRangeQuery(
    val from: OffsetDateTime,
    val to: OffsetDateTime,
    val granularity: Granularity = Granularity.DAILY
) {
    val intervalExpression: String get() = granularity.sql
}

// Used as a @RequestParam (comma-separated, max 100 codes)
// Validation is done in the controller since it arrives as a query parameter, not a body
data class BatchClicksQuery(
    val codes: List<String>
)

enum class Granularity(val sql: String) {
    HOURLY("1 hour"),
    DAILY("1 day"),
    MONTHLY("1 month")
}

// ── Summary ───────────────────────────────────────────────────────────────────

data class SummaryPeriod(
    @JsonProperty("from") val from: OffsetDateTime,
    @JsonProperty("to") val to: OffsetDateTime
)

data class TopReferrerItem(
    @JsonProperty("referrer") val referrer: String,
    @JsonProperty("clicks") val clicks: Long
)

data class TopCountryItem(
    @JsonProperty("country") val country: String,
    @JsonProperty("clicks") val clicks: Long
)

data class TopDeviceItem(
    @JsonProperty("device_type") val deviceType: String,
    @JsonProperty("clicks") val clicks: Long
)

data class SummaryResponse(
    @JsonProperty("code") val code: String,
    @JsonProperty("period") val period: SummaryPeriod,
    @JsonProperty("total_clicks") val totalClicks: Long,
    @JsonProperty("unique_clicks") val uniqueClicks: Long,
    @JsonProperty("top_referrers") val topReferrers: List<TopReferrerItem>,
    @JsonProperty("top_countries") val topCountries: List<TopCountryItem>,
    @JsonProperty("top_devices") val topDevices: List<TopDeviceItem>
)

// ── Timeseries ────────────────────────────────────────────────────────────────

data class TimestampBucket(
    @JsonProperty("bucket") val bucket: OffsetDateTime,
    @JsonProperty("total_clicks") val totalClicks: Long,
    @JsonProperty("unique_clicks") val uniqueClicks: Long
)

data class TimeseriesResponse(
    @JsonProperty("code") val code: String,
    @JsonProperty("granularity") val granularity: Granularity,
    @JsonProperty("from") val from: OffsetDateTime,
    @JsonProperty("to") val to: OffsetDateTime,
    @JsonProperty("data") val data: List<TimestampBucket>
)

// ── Referrers ─────────────────────────────────────────────────────────────────

data class ReferrerRow(
    @JsonProperty("referrer") val referrer: String,
    @JsonProperty("total_clicks") val totalClicks: Long,
    @JsonProperty("unique_clicks") val uniqueClicks: Long
)

data class ReferrersResponse(
    @JsonProperty("code") val code: String,
    @JsonProperty("from") val from: OffsetDateTime,
    @JsonProperty("to") val to: OffsetDateTime,
    @JsonProperty("referrers") val referrers: List<ReferrerRow>
)

// ── Locations ─────────────────────────────────────────────────────────────────
// Shape matches spec: countries → cities nesting

data class CityRow(
    @JsonProperty("city") val city: String,
    @JsonProperty("clicks") val clicks: Long
)

data class CountryRow(
    @JsonProperty("country") val country: String,
    @JsonProperty("total_clicks") val totalClicks: Long,
    @JsonProperty("cities") val cities: List<CityRow>
)

data class LocationsResponse(
    @JsonProperty("code") val code: String,
    @JsonProperty("from") val from: OffsetDateTime,
    @JsonProperty("to") val to: OffsetDateTime,
    @JsonProperty("countries") val countries: List<CountryRow>
)

// ── Devices ───────────────────────────────────────────────────────────────────

data class BrowserRow(
    @JsonProperty("browser") val browser: String,
    @JsonProperty("clicks") val clicks: Long
)

data class OsRow(
    @JsonProperty("os") val os: String,
    @JsonProperty("clicks") val clicks: Long
)

data class DeviceTypeRow(
    @JsonProperty("device_type") val deviceType: String,
    @JsonProperty("clicks") val clicks: Long
)

data class DevicesResponse(
    @JsonProperty("code") val code: String,
    @JsonProperty("from") val from: OffsetDateTime,
    @JsonProperty("to") val to: OffsetDateTime,
    @JsonProperty("device_types") val deviceTypes: List<DeviceTypeRow>,
    @JsonProperty("browsers") val browsers: List<BrowserRow>,
    @JsonProperty("operating_systems") val operatingSystems: List<OsRow>
)

// ── UTM ───────────────────────────────────────────────────────────────────────

data class UTMRow(
    @JsonProperty("utm_source") val utmSource: String?,
    @JsonProperty("utm_medium") val utmMedium: String?,
    @JsonProperty("utm_campaign") val utmCampaign: String?,
    @JsonProperty("total_clicks") val totalClicks: Long,
    @JsonProperty("unique_clicks") val uniqueClicks: Long
)

data class UTMResponse(
    @JsonProperty("code") val code: String,
    @JsonProperty("from") val from: OffsetDateTime,
    @JsonProperty("to") val to: OffsetDateTime,
    @JsonProperty("campaigns") val campaigns: List<UTMRow>
)

// ── Batch clicks ──────────────────────────────────────────────────────────────
// Response shape matches spec: { "click_counts": { "aB3xYz9k": { "total": 1234 } } }

data class ClickCountEntry(
    @JsonProperty("total") val total: Long
)

data class BatchClicksResponse(
    @JsonProperty("click_counts") val clickCounts: Map<String, ClickCountEntry>
)
