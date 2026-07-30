package com.faturl.analyticsservice.unit.kafka.event

import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.faturl.analyticsservice.kafka.event.LifecycleEvent
import com.faturl.analyticsservice.kafka.event.LifecycleEventType
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.OffsetDateTime
import java.util.UUID

class LifecycleEventTest {

    private val objectMapper = jacksonObjectMapper().findAndRegisterModules()
    private val userId = UUID.randomUUID()

    @Test
    fun `canonical occurred_at takes precedence for every event type`() {
        val canonical = OffsetDateTime.parse("2026-07-29T10:15:30Z")
        val legacy = OffsetDateTime.parse("2026-07-28T09:00:00Z")

        legacyFields.forEach { (eventType, fieldName) ->
            val event = event(eventType, mapOf("occurred_at" to canonical, fieldName to legacy))

            assertEquals(canonical, event.resolvedOccurredAt, eventType.name)
        }
    }

    @Test
    fun `legacy event-specific timestamps resolve for every event type`() {
        val expected = OffsetDateTime.parse("2026-07-29T10:15:30Z")

        legacyFields.forEach { (eventType, fieldName) ->
            val event = event(eventType, mapOf(fieldName to expected))

            assertEquals(expected, event.resolvedOccurredAt, eventType.name)
        }
    }

    @Test
    fun `legacy fallback ignores timestamp fields belonging to another event type`() {
        val createdAt = OffsetDateTime.parse("2026-07-01T00:00:00Z")
        val deletedAt = OffsetDateTime.parse("2026-07-29T10:15:30Z")
        val event = event(
            LifecycleEventType.BINNED,
            mapOf("created_at" to createdAt, "deleted_at" to deletedAt)
        )

        assertEquals(deletedAt, event.resolvedOccurredAt)
    }

    @Test
    fun `every event type rejects a missing timestamp`() {
        LifecycleEventType.entries.forEach { eventType ->
            val event = event(eventType, emptyMap())

            assertThrows(IllegalStateException::class.java, { event.resolvedOccurredAt }, eventType.name)
        }
    }

    private fun event(
        eventType: LifecycleEventType,
        timestamps: Map<String, OffsetDateTime>
    ): LifecycleEvent {
        val node = objectMapper.createObjectNode()
            .put("event_type", eventType.name.lowercase())
            .put("code", "abc12345")
            .put("user_id", userId.toString())
        timestamps.forEach { (field, value) -> node.put(field, value.toString()) }
        return objectMapper.treeToValue(node, LifecycleEvent::class.java)
    }

    private companion object {
        val legacyFields = mapOf(
            LifecycleEventType.CREATED to "created_at",
            LifecycleEventType.BINNED to "deleted_at",
            LifecycleEventType.RESTORED to "restored_at",
            LifecycleEventType.PURGED to "purged_at"
        )
    }
}
