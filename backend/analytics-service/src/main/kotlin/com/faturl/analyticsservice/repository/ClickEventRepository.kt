/**
 * ClickEventRepository
 * Responsibility : All database queries against click_events TimescaleDB hypertable
 * Pattern used   : Spring Data JPA with native SQL for time_bucket() and TimescaleDB functions
 * Dependencies   : JPA, TimescaleDB (PostgreSQL-compatible)
 */

package com.faturl.analyticsservice.repository

import com.faturl.analyticsservice.domain.ClickEventEntity
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import java.time.Instant
import java.time.OffsetDateTime
import java.util.UUID

interface ClickEventRepository : JpaRepository<ClickEventEntity, UUID> {

    // ── Summary ─────────────────────────────────────────────────────────────

    @Query("""
        SELECT COUNT(*) AS "totalClicks",
               COUNT(DISTINCT visitor_hash) AS "uniqueClicks"
        FROM click_events
        WHERE code = :code AND clicked_at BETWEEN :from AND :to
    """, nativeQuery = true)
    fun findSummary(
        @Param("code") code: String,
        @Param("from") from: OffsetDateTime,
        @Param("to") to: OffsetDateTime
    ): SummaryProjection

    @Query("""
        SELECT COALESCE(referrer, 'direct') AS referrer, COUNT(*) AS clicks
        FROM click_events
        WHERE code = :code AND clicked_at BETWEEN :from AND :to
        GROUP BY referrer ORDER BY clicks DESC LIMIT 10
    """, nativeQuery = true)
    fun findTopReferrers(
        @Param("code") code: String,
        @Param("from") from: OffsetDateTime,
        @Param("to") to: OffsetDateTime
    ): List<ReferrerProjection>

    @Query("""
        SELECT COALESCE(country, 'Unknown') AS country, COUNT(*) AS clicks
        FROM click_events
        WHERE code = :code AND clicked_at BETWEEN :from AND :to
        GROUP BY country ORDER BY clicks DESC LIMIT 10
    """, nativeQuery = true)
    fun findTopCountries(
        @Param("code") code: String,
        @Param("from") from: OffsetDateTime,
        @Param("to") to: OffsetDateTime
    ): List<CountryProjection>

    @Query("""
        SELECT COALESCE(device_type, 'Unknown') AS "deviceType", COUNT(*) AS clicks
        FROM click_events
        WHERE code = :code AND clicked_at BETWEEN :from AND :to
        GROUP BY device_type ORDER BY clicks DESC
    """, nativeQuery = true)
    fun findTopDeviceTypes(
        @Param("code") code: String,
        @Param("from") from: OffsetDateTime,
        @Param("to") to: OffsetDateTime
    ): List<DeviceTypeProjection>

    // ── Timeseries ────────────────────────────────────────────────────────────

    @Query("""
        SELECT time_bucket(CAST(:interval AS INTERVAL), clicked_at) AS bucket,
               COUNT(*) AS "totalClicks",
               COUNT(DISTINCT visitor_hash) AS "uniqueClicks"
        FROM click_events
        WHERE code = :code AND clicked_at BETWEEN :from AND :to
        GROUP BY bucket ORDER BY bucket
    """, nativeQuery = true)
    fun findTimeseries(
        @Param("code") code: String,
        @Param("from") from: OffsetDateTime,
        @Param("to") to: OffsetDateTime,
        @Param("interval") interval: String
    ): List<TimeseriesProjection>

    // ── Referrers detail ──────────────────────────────────────────────────────

    @Query("""
        SELECT COALESCE(referrer, 'direct') AS referrer,
               COUNT(*) AS "totalClicks",
               COUNT(DISTINCT visitor_hash) AS "uniqueClicks"
        FROM click_events
        WHERE code = :code AND clicked_at BETWEEN :from AND :to
        GROUP BY referrer ORDER BY COUNT(*) DESC LIMIT 20
    """, nativeQuery = true)
    fun findReferrers(
        @Param("code") code: String,
        @Param("from") from: OffsetDateTime,
        @Param("to") to: OffsetDateTime
    ): List<ReferrerDetailProjection>

    // ── Locations ─────────────────────────────────────────────────────────────

    @Query("""
        SELECT COALESCE(country, 'Unknown') AS country,
               COALESCE(city, 'Unknown') AS city,
               COUNT(*) AS clicks
        FROM click_events
        WHERE code = :code AND clicked_at BETWEEN :from AND :to
          AND country IS NOT NULL
        GROUP BY country, city ORDER BY clicks DESC LIMIT 50
    """, nativeQuery = true)
    fun findLocations(
        @Param("code") code: String,
        @Param("from") from: OffsetDateTime,
        @Param("to") to: OffsetDateTime
    ): List<LocationProjection>

    // ── Devices detail ────────────────────────────────────────────────────────

    @Query("""
        SELECT COALESCE(browser, 'Unknown') AS browser, COUNT(*) AS clicks
        FROM click_events
        WHERE code = :code AND clicked_at BETWEEN :from AND :to
        GROUP BY browser ORDER BY clicks DESC LIMIT 10
    """, nativeQuery = true)
    fun findBrowsers(
        @Param("code") code: String,
        @Param("from") from: OffsetDateTime,
        @Param("to") to: OffsetDateTime
    ): List<BrowserProjection>

    @Query("""
        SELECT COALESCE(os, 'Unknown') AS os, COUNT(*) AS clicks
        FROM click_events
        WHERE code = :code AND clicked_at BETWEEN :from AND :to
        GROUP BY os ORDER BY clicks DESC LIMIT 10
    """, nativeQuery = true)
    fun findOperatingSystems(
        @Param("code") code: String,
        @Param("from") from: OffsetDateTime,
        @Param("to") to: OffsetDateTime
    ): List<OsProjection>

    // ── UTM ───────────────────────────────────────────────────────────────────

    @Query("""
        SELECT utm_source AS "utmSource",
               utm_medium AS "utmMedium",
               utm_campaign AS "utmCampaign",
               COUNT(*) AS "totalClicks",
               COUNT(DISTINCT visitor_hash) AS "uniqueClicks"
        FROM click_events
        WHERE code = :code AND clicked_at BETWEEN :from AND :to
          AND utm_source IS NOT NULL
        GROUP BY utm_source, utm_medium, utm_campaign
        ORDER BY COUNT(*) DESC LIMIT 20
    """, nativeQuery = true)
    fun findUTMCampaigns(
        @Param("code") code: String,
        @Param("from") from: OffsetDateTime,
        @Param("to") to: OffsetDateTime
    ): List<UTMProjection>

    /**
     * Idempotent insert — ON CONFLICT (event_id, clicked_at) DO NOTHING.
     * Returns 1 if the row was inserted (new event), 0 if it was a duplicate.
     * Used by the Kafka consumer to implement at-least-once with dedup.
     */
    @Modifying
    @Query(
        value = """
            INSERT INTO click_events (
                event_id, code, clicked_at, visitor_hash, ip_address, user_agent,
                referrer, country, city, device_type, browser, os,
                utm_source, utm_medium, utm_campaign, utm_term, utm_content,
                request_id, created_at
            ) VALUES (
                :#{#e.eventId}, :#{#e.code}, :#{#e.clickedAt}, :#{#e.visitorHash},
                :#{#e.ipAddress}, :#{#e.userAgent}, :#{#e.referrer}, :#{#e.country},
                :#{#e.city}, :#{#e.deviceType}, :#{#e.browser}, :#{#e.os},
                :#{#e.utmSource}, :#{#e.utmMedium}, :#{#e.utmCampaign}, :#{#e.utmTerm},
                :#{#e.utmContent}, :#{#e.requestId}, NOW()
            )
            ON CONFLICT (event_id, clicked_at) DO NOTHING
        """,
        nativeQuery = true
    )
    fun insertIfAbsent(@Param("e") entity: ClickEventEntity): Int

    /**
     * Atomic UPSERT for click totals — avoids read-modify-write race condition.
     * Called only when insertIfAbsent returned 1 (genuine new event).
     */
    @Modifying
    @Query(
        value = """
            INSERT INTO link_click_totals (code, total_clicks, updated_at)
            VALUES (:code, 1, NOW())
            ON CONFLICT (code) DO UPDATE SET
                total_clicks = link_click_totals.total_clicks + 1,
                updated_at   = NOW()
        """,
        nativeQuery = true
    )
    fun upsertClickTotal(@Param("code") code: String)

    // ── Purge ─────────────────────────────────────────────────────────────────

    @Modifying
    @Query(
        value = """
            DELETE FROM click_events
            WHERE ctid IN (
                SELECT ctid FROM click_events WHERE code = :code LIMIT :batchSize
            )
        """,
        nativeQuery = true
    )
    fun deleteByCodeBatch(@Param("code") code: String, @Param("batchSize") batchSize: Int): Int

}

// ── Projection interfaces ─────────────────────────────────────────────────────

interface SummaryProjection {
    fun getTotalClicks(): Long
    fun getUniqueClicks(): Long
}

interface ReferrerProjection {
    fun getReferrer(): String
    fun getClicks(): Long
}

interface CountryProjection {
    fun getCountry(): String
    fun getClicks(): Long
}

interface DeviceTypeProjection {
    fun getDeviceType(): String
    fun getClicks(): Long
}

interface TimeseriesProjection {
    fun getBucket(): Instant
    fun getTotalClicks(): Long
    fun getUniqueClicks(): Long
}

interface ReferrerDetailProjection {
    fun getReferrer(): String
    fun getTotalClicks(): Long
    fun getUniqueClicks(): Long
}

interface LocationProjection {
    fun getCountry(): String
    fun getCity(): String
    fun getClicks(): Long
}

interface BrowserProjection {
    fun getBrowser(): String
    fun getClicks(): Long
}

interface OsProjection {
    fun getOs(): String
    fun getClicks(): Long
}

interface UTMProjection {
    fun getUtmSource(): String?
    fun getUtmMedium(): String?
    fun getUtmCampaign(): String?
    fun getTotalClicks(): Long
    fun getUniqueClicks(): Long
}
