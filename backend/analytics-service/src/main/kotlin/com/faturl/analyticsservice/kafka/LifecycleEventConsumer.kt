/**
 * LifecycleEventConsumer
 * Responsibility : Consumes link.lifecycle Kafka events — maintains link_owners projection
 * Pattern used   : Kafka @KafkaListener with transactional state transitions per event type
 * Dependencies   : LinkOwnerRepository, PurgeQueueRepository, LinkClickTotalRepository
 */

package com.faturl.analyticsservice.kafka

import com.faturl.analyticsservice.domain.LinkOwner
import com.faturl.analyticsservice.domain.PurgeQueue
import com.faturl.analyticsservice.kafka.event.LifecycleEvent
import com.faturl.analyticsservice.kafka.event.LifecycleEventType
import com.faturl.analyticsservice.repository.LinkOwnerRepository
import com.faturl.analyticsservice.repository.PurgeQueueRepository
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.kafka.annotation.KafkaListener
import org.springframework.messaging.handler.annotation.Payload
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional
import java.time.OffsetDateTime

@Component
class LifecycleEventConsumer(
    private val linkOwnerRepository: LinkOwnerRepository,
    private val purgeQueueRepository: PurgeQueueRepository,
    private val objectMapper: ObjectMapper
) {

    private val log = LoggerFactory.getLogger(javaClass)

    @KafkaListener(
        topics = ["\${app.kafka.topic.lifecycle:link.lifecycle}"],
        groupId = "\${spring.kafka.consumer.group-id}",
        containerFactory = "kafkaListenerContainerFactory"
    )
    @Transactional
    fun consume(@Payload rawMessage: String) {
        val event = objectMapper.readValue(rawMessage, LifecycleEvent::class.java)
        event.resolvedOccurredAt // Validate every event, including PURGED, before changing state.
        when (event.eventType) {
            LifecycleEventType.CREATED -> handleCreated(event)
            LifecycleEventType.BINNED -> handleBinned(event)
            LifecycleEventType.RESTORED -> handleRestored(event)
            LifecycleEventType.PURGED -> handlePurged(event)
        }
    }

    private fun handleCreated(event: LifecycleEvent) {
        if (linkOwnerRepository.existsById(event.code)) {
            log.info("lifecycle.created.duplicate code={}", event.code)
            return
        }
        val owner = LinkOwner(
            code = event.code,
            userId = event.userId,
            createdAt = event.resolvedOccurredAt
        )
        linkOwnerRepository.save(owner)
        log.info("lifecycle.created code={} userId={}", event.code, event.userId)
    }

    private fun handleBinned(event: LifecycleEvent) {
        val ts = event.resolvedOccurredAt
        val updated = linkOwnerRepository.markBinned(event.code, ts)
        if (updated == 0) {
            // Heal projection gap when CREATED was missed by upserting binned state directly.
            linkOwnerRepository.upsertOwnerState(
                code = event.code,
                userId = event.userId,
                createdAt = event.createdAt ?: ts,
                deletedAt = ts
            )
            log.info("lifecycle.binned.upserted code={}", event.code)
        } else {
            log.info("lifecycle.binned code={}", event.code)
        }
    }

    private fun handleRestored(event: LifecycleEvent) {
        val ts = event.resolvedOccurredAt
        val updated = linkOwnerRepository.markRestored(event.code)
        if (updated == 0) {
            // Heal projection gap when CREATED was missed by upserting active state directly.
            linkOwnerRepository.upsertOwnerState(
                code = event.code,
                userId = event.userId,
                createdAt = event.createdAt ?: ts,
                deletedAt = null
            )
            log.info("lifecycle.restored.upserted code={}", event.code)
        } else {
            log.info("lifecycle.restored code={}", event.code)
        }
    }

    private fun handlePurged(event: LifecycleEvent) {
        // Insert purge_queue FIRST (crash-safe: a duplicate entry is idempotent via PK constraint).
        // link_click_totals is NOT deleted here — the purge worker owns that cleanup after
        // all click_events are wiped.
        if (!purgeQueueRepository.existsByCode(event.code)) {
            purgeQueueRepository.save(PurgeQueue(code = event.code, queuedAt = OffsetDateTime.now()))
        }
        linkOwnerRepository.deleteByCode(event.code)
        log.info("lifecycle.purged code={}", event.code)
    }
}
