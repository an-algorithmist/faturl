/**
 * AnalyticsService
 * Responsibility : Interface defining all analytics query operations
 * Pattern used   : Service layer interface — controllers depend on this, not the implementation
 * Dependencies   : None
 */

package com.faturl.analyticsservice.service

import com.faturl.analyticsservice.api.dto.AnalyticsRangeQuery
import com.faturl.analyticsservice.api.dto.BatchClicksResponse
import com.faturl.analyticsservice.api.dto.DevicesResponse
import com.faturl.analyticsservice.api.dto.LocationsResponse
import com.faturl.analyticsservice.api.dto.ReferrersResponse
import com.faturl.analyticsservice.api.dto.SummaryResponse
import com.faturl.analyticsservice.api.dto.TimeseriesResponse
import com.faturl.analyticsservice.api.dto.UTMResponse
import java.util.UUID

interface AnalyticsService {

    fun getSummary(code: String, query: AnalyticsRangeQuery, userId: UUID, bearerToken: String): SummaryResponse

    fun getTimeseries(code: String, query: AnalyticsRangeQuery, userId: UUID, bearerToken: String): TimeseriesResponse

    fun getReferrers(code: String, query: AnalyticsRangeQuery, userId: UUID, bearerToken: String): ReferrersResponse

    fun getLocations(code: String, query: AnalyticsRangeQuery, userId: UUID, bearerToken: String): LocationsResponse

    fun getDevices(code: String, query: AnalyticsRangeQuery, userId: UUID, bearerToken: String): DevicesResponse

    fun getUTM(code: String, query: AnalyticsRangeQuery, userId: UUID, bearerToken: String): UTMResponse

    fun getBatchClicks(codes: List<String>, userId: UUID): BatchClicksResponse
}
