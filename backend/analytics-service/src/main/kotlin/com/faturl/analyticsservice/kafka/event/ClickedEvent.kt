/**
 * ClickedEvent
 * Responsibility : Deserialized payload from the link.clicked Kafka topic
 * Pattern used   : Immutable data class — matches redirect-service ClickEvent JSON shape
 * Dependencies   : Jackson
 */

package com.faturl.analyticsservice.kafka.event

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import com.fasterxml.jackson.annotation.JsonProperty
import java.time.OffsetDateTime
import java.util.UUID

@JsonIgnoreProperties(ignoreUnknown = true)
data class ClickedEvent(
    @JsonProperty("event_id")
    val eventId: UUID,

    @JsonProperty("code")
    val code: String,

    @JsonProperty("clicked_at")
    val clickedAt: OffsetDateTime,

    @JsonProperty("visitor_hash")
    val visitorHash: String,

    @JsonProperty("ip_address")
    val ipAddress: String? = null,

    @JsonProperty("user_agent")
    val userAgent: String? = null,

    @JsonProperty("referrer")
    val referrer: String? = null,

    @JsonProperty("utm_source")
    val utmSource: String? = null,

    @JsonProperty("utm_medium")
    val utmMedium: String? = null,

    @JsonProperty("utm_campaign")
    val utmCampaign: String? = null,

    @JsonProperty("utm_term")
    val utmTerm: String? = null,

    @JsonProperty("utm_content")
    val utmContent: String? = null,

    @JsonProperty("request_id")
    val requestId: String? = null
)
