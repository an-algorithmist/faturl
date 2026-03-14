/**
 * AnalyticsController
 * Responsibility : REST endpoints for analytics queries — zero business logic, delegates to service
 * Pattern used   : Spring MVC controller, JWT principal extraction, ResponseEntity<T>
 * Dependencies   : AnalyticsService, Spring Security
 */

package com.faturl.analyticsservice.api

import com.faturl.analyticsservice.api.dto.AnalyticsRangeQuery
import com.faturl.analyticsservice.api.dto.BatchClicksResponse
import com.faturl.analyticsservice.api.dto.DevicesResponse
import com.faturl.analyticsservice.api.dto.Granularity
import com.faturl.analyticsservice.api.dto.LocationsResponse
import com.faturl.analyticsservice.api.dto.ReferrersResponse
import com.faturl.analyticsservice.api.dto.SummaryResponse
import com.faturl.analyticsservice.api.dto.TimeseriesResponse
import com.faturl.analyticsservice.api.dto.UTMResponse
import com.faturl.analyticsservice.exception.ValidationException
import com.faturl.analyticsservice.service.AnalyticsService
import org.springframework.http.HttpHeaders
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

@RestController
@RequestMapping("/api/v1/analytics")
class AnalyticsController(private val analyticsService: AnalyticsService) {

    @GetMapping("/links/{code}/summary")
    fun getSummary(
        @PathVariable code: String,
        @RequestParam from: LocalDate,
        @RequestParam to: LocalDate,
        @AuthenticationPrincipal jwt: Jwt,
        @RequestHeader(HttpHeaders.AUTHORIZATION) authorization: String
    ): ResponseEntity<SummaryResponse> {
        val query = buildRangeQuery(from.toStartOfDay(), to.toEndOfDay(), null)
        val result = analyticsService.getSummary(code, query, extractUserId(jwt), authorization)
        return ResponseEntity.ok(result)
    }

    @GetMapping("/links/{code}/timeseries")
    fun getTimeseries(
        @PathVariable code: String,
        @RequestParam from: LocalDate,
        @RequestParam to: LocalDate,
        @RequestParam(defaultValue = "daily") granularity: String,
        @AuthenticationPrincipal jwt: Jwt,
        @RequestHeader(HttpHeaders.AUTHORIZATION) authorization: String
    ): ResponseEntity<TimeseriesResponse> {
        val query = buildRangeQuery(from.toStartOfDay(), to.toEndOfDay(), parseGranularity(granularity))
        val result = analyticsService.getTimeseries(code, query, extractUserId(jwt), authorization)
        return ResponseEntity.ok(result)
    }

    @GetMapping("/links/{code}/referrers")
    fun getReferrers(
        @PathVariable code: String,
        @RequestParam from: LocalDate,
        @RequestParam to: LocalDate,
        @AuthenticationPrincipal jwt: Jwt,
        @RequestHeader(HttpHeaders.AUTHORIZATION) authorization: String
    ): ResponseEntity<ReferrersResponse> {
        val query = buildRangeQuery(from.toStartOfDay(), to.toEndOfDay(), null)
        val result = analyticsService.getReferrers(code, query, extractUserId(jwt), authorization)
        return ResponseEntity.ok(result)
    }

    @GetMapping("/links/{code}/locations")
    fun getLocations(
        @PathVariable code: String,
        @RequestParam from: LocalDate,
        @RequestParam to: LocalDate,
        @AuthenticationPrincipal jwt: Jwt,
        @RequestHeader(HttpHeaders.AUTHORIZATION) authorization: String
    ): ResponseEntity<LocationsResponse> {
        val query = buildRangeQuery(from.toStartOfDay(), to.toEndOfDay(), null)
        val result = analyticsService.getLocations(code, query, extractUserId(jwt), authorization)
        return ResponseEntity.ok(result)
    }

    @GetMapping("/links/{code}/devices")
    fun getDevices(
        @PathVariable code: String,
        @RequestParam from: LocalDate,
        @RequestParam to: LocalDate,
        @AuthenticationPrincipal jwt: Jwt,
        @RequestHeader(HttpHeaders.AUTHORIZATION) authorization: String
    ): ResponseEntity<DevicesResponse> {
        val query = buildRangeQuery(from.toStartOfDay(), to.toEndOfDay(), null)
        val result = analyticsService.getDevices(code, query, extractUserId(jwt), authorization)
        return ResponseEntity.ok(result)
    }

    @GetMapping("/links/{code}/utm")
    fun getUTM(
        @PathVariable code: String,
        @RequestParam from: LocalDate,
        @RequestParam to: LocalDate,
        @AuthenticationPrincipal jwt: Jwt,
        @RequestHeader(HttpHeaders.AUTHORIZATION) authorization: String
    ): ResponseEntity<UTMResponse> {
        val query = buildRangeQuery(from.toStartOfDay(), to.toEndOfDay(), null)
        val result = analyticsService.getUTM(code, query, extractUserId(jwt), authorization)
        return ResponseEntity.ok(result)
    }

    // Spec: GET /api/v1/analytics/batch/clicks?codes=aB3xYz9k,cD4wEf2j (comma-separated, max 100)
    @GetMapping("/batch/clicks")
    fun getBatchClicks(
        @RequestParam codes: String,
        @AuthenticationPrincipal jwt: Jwt
    ): ResponseEntity<BatchClicksResponse> {
        val codeList = codes.split(",").map { it.trim() }.filter { it.isNotBlank() }
        if (codeList.isEmpty() || codeList.size > 100) {
            throw ValidationException("codes must contain between 1 and 100 comma-separated values")
        }
        val result = analyticsService.getBatchClicks(codeList, extractUserId(jwt))
        return ResponseEntity.ok(result)
    }

    private fun buildRangeQuery(
        from: OffsetDateTime,
        to: OffsetDateTime,
        granularity: Granularity?
    ): AnalyticsRangeQuery {
        if (from.isAfter(to)) {
            throw ValidationException("'from' must be before 'to'")
        }
        return AnalyticsRangeQuery(from = from, to = to, granularity = granularity ?: Granularity.DAILY)
    }

    private fun parseGranularity(value: String): Granularity {
        return runCatching { Granularity.valueOf(value.uppercase()) }
            .getOrElse {
                throw ValidationException("granularity must be one of: hourly, daily, monthly")
            }
    }

    private fun LocalDate.toStartOfDay(): OffsetDateTime = atStartOfDay().atOffset(ZoneOffset.UTC)
    private fun LocalDate.toEndOfDay(): OffsetDateTime = atTime(23, 59, 59).atOffset(ZoneOffset.UTC)

    private fun extractUserId(jwt: Jwt): UUID =
        UUID.fromString(jwt.subject)
}
