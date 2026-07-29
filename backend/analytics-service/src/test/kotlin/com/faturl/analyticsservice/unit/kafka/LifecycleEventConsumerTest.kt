package com.faturl.analyticsservice.unit.kafka

import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.faturl.analyticsservice.domain.LinkOwner
import com.faturl.analyticsservice.kafka.LifecycleEventConsumer
import com.faturl.analyticsservice.repository.LinkOwnerRepository
import com.faturl.analyticsservice.repository.PurgeQueueRepository
import io.mockk.*
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.OffsetDateTime
import java.util.UUID

class LifecycleEventConsumerTest {

    private val linkOwnerRepository = mockk<LinkOwnerRepository>(relaxed = true)
    private val purgeQueueRepository = mockk<PurgeQueueRepository>(relaxed = true)
    private val objectMapper = jacksonObjectMapper().findAndRegisterModules()
    private val consumer = LifecycleEventConsumer(linkOwnerRepository, purgeQueueRepository, objectMapper)

    @Test
    fun `canonical created event stores the resolved timestamp`() {
        val userId = UUID.randomUUID()
        val occurredAt = OffsetDateTime.parse("2026-07-29T10:15:30Z")
        val owner = slot<LinkOwner>()
        every { linkOwnerRepository.existsById("abc12345") } returns false
        every { linkOwnerRepository.save(any<LinkOwner>()) } answers { firstArg() }

        consumer.consume(
            """
            {
              "event_type": "created",
              "code": "abc12345",
              "user_id": "$userId",
              "occurred_at": "$occurredAt"
            }
            """.trimIndent()
        )

        verify(exactly = 1) { linkOwnerRepository.save(capture(owner)) }
        assertEquals("abc12345", owner.captured.code)
        assertEquals(userId, owner.captured.userId)
        assertEquals(occurredAt, owner.captured.createdAt)
        verify { purgeQueueRepository wasNot Called }
    }

    @Test
    fun `timestamp-less purged event is rejected before state changes`() {
        val rawMessage = """
            {
              "event_type": "purged",
              "code": "abc12345",
              "user_id": "${UUID.randomUUID()}"
            }
        """.trimIndent()

        assertThrows(IllegalStateException::class.java) { consumer.consume(rawMessage) }
        verify { linkOwnerRepository wasNot Called }
        verify { purgeQueueRepository wasNot Called }
    }
}
