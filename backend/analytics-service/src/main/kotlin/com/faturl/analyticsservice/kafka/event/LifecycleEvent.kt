/**
 * LifecycleEvent
 * Responsibility : Deserialized payload from the link.lifecycle Kafka topic
 * Pattern used   : Immutable data class + EventType enum — one event shape, multiple actions
 * Dependencies   : Jackson
 */

package com.faturl.analyticsservice.kafka.event

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import com.fasterxml.jackson.annotation.JsonCreator
import com.fasterxml.jackson.annotation.JsonProperty
import java.time.OffsetDateTime
import java.util.UUID

enum class LifecycleEventType {
    CREATED, BINNED, RESTORED, PURGED;

    companion object {
        @JvmStatic
        @JsonCreator
        fun fromValue(value: String): LifecycleEventType {
            return valueOf(value.trim().uppercase())
        }
    }
}

@JsonIgnoreProperties(ignoreUnknown = true)
data class LifecycleEvent(
    @JsonProperty("event_type")
    val eventType: LifecycleEventType,

    @JsonProperty("code")
    val code: String,

    @JsonProperty("user_id")
    val userId: UUID,

    @JsonProperty("occurred_at")
    val occurredAt: OffsetDateTime,

    @JsonProperty("created_at")
    val createdAt: OffsetDateTime? = null
)
