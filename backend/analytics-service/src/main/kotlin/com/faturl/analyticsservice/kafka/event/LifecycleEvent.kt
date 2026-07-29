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

    /**
     * Canonical timestamp — present on all events produced after the schema alignment fix.
     * Legacy events may omit this field and supply only an event-specific timestamp instead.
     */
    @JsonProperty("occurred_at")
    val occurredAt: OffsetDateTime? = null,

    @JsonProperty("created_at")
    val createdAt: OffsetDateTime? = null,

    @JsonProperty("deleted_at")
    val deletedAt: OffsetDateTime? = null,

    @JsonProperty("restored_at")
    val restoredAt: OffsetDateTime? = null,

    @JsonProperty("purged_at")
    val purgedAt: OffsetDateTime? = null,
) {
    /**
     * Resolves the event timestamp regardless of which field name the producer used.
     * Preference order: occurred_at (canonical), then the field matching event_type.
     * Events without either timestamp are invalid.
     */
    val resolvedOccurredAt: OffsetDateTime
        get() = occurredAt
            ?: when (eventType) {
                LifecycleEventType.CREATED -> createdAt
                LifecycleEventType.BINNED -> deletedAt
                LifecycleEventType.RESTORED -> restoredAt
                LifecycleEventType.PURGED -> purgedAt
            }
            ?: throw IllegalStateException(
                "lifecycle.event.no_timestamp code=$code eventType=$eventType"
            )
}
