/**
 * ClickEventEntity
 * Responsibility : JPA entity for the click_events TimescaleDB hypertable
 * Pattern used   : Repository pattern — no business logic, append-only
 * Dependencies   : JPA, TimescaleDB (PostgreSQL-compatible DDL)
 */

package com.faturl.analyticsservice.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import org.hibernate.annotations.Immutable
import java.time.OffsetDateTime
import java.util.UUID

// Append-only — never updated through JPA. All inserts use insertIfAbsent (native SQL).
// @Id is event_id alone for JPA identity purposes; the actual DB PK is (event_id, clicked_at)
// because TimescaleDB requires the partition column in the PK. This mismatch is intentional
// and safe since we never call save() or merge() on this entity.
@Entity
@Immutable
@Table(name = "click_events")
class ClickEventEntity(

    @Id
    @Column(name = "event_id", nullable = false, updatable = false)
    val eventId: UUID,

    @Column(name = "code", nullable = false, length = 8, updatable = false)
    val code: String,

    @Column(name = "clicked_at", nullable = false, updatable = false)
    val clickedAt: OffsetDateTime,

    @Column(name = "visitor_hash", nullable = false, length = 64, updatable = false)
    val visitorHash: String,

    @Column(name = "ip_address", length = 45)
    val ipAddress: String? = null,

    @Column(name = "user_agent", columnDefinition = "text")
    val userAgent: String? = null,

    @Column(name = "referrer", length = 2048)
    val referrer: String? = null,

    @Column(name = "country", length = 2)
    val country: String? = null,

    @Column(name = "city", length = 100)
    val city: String? = null,

    @Column(name = "device_type", length = 20)
    val deviceType: String? = null,

    @Column(name = "browser", length = 50)
    val browser: String? = null,

    @Column(name = "os", length = 50)
    val os: String? = null,

    @Column(name = "utm_source", length = 255)
    val utmSource: String? = null,

    @Column(name = "utm_medium", length = 255)
    val utmMedium: String? = null,

    @Column(name = "utm_campaign", length = 255)
    val utmCampaign: String? = null,

    @Column(name = "utm_term", length = 255)
    val utmTerm: String? = null,

    @Column(name = "utm_content", length = 255)
    val utmContent: String? = null,

    @Column(name = "request_id", length = 36)
    val requestId: String? = null,

    @Column(name = "created_at", nullable = false, updatable = false)
    val createdAt: OffsetDateTime = OffsetDateTime.now()
)
