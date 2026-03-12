/**
 * OutboxKafkaPublisher
 * Responsibility : Publish outbox events to Kafka topics and mark them as published
 * Pattern used   : Transactional Outbox — poller calls this to drain the outbox table
 * Dependencies   : KafkaTemplate, OutboxRepository
 */

package com.faturl.linkservice.kafka

import com.faturl.linkservice.domain.Outbox
import com.faturl.linkservice.repository.OutboxRepository
import org.slf4j.LoggerFactory
import org.springframework.kafka.core.KafkaTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.OffsetDateTime

private const val TOPIC_LIFECYCLE = "link.lifecycle"
private const val TOPIC_UPDATED = "link.updated"
private const val MAX_ERROR_LENGTH = 1000

@Service
class OutboxKafkaPublisher(
    private val kafkaTemplate: KafkaTemplate<String, String>,
    private val outboxRepository: OutboxRepository
) {

    private val log = LoggerFactory.getLogger(OutboxKafkaPublisher::class.java)

    /**
     * Attempt to publish one outbox event to Kafka.
     * On success: marks published_at. On failure: increments retry_count and records error.
     * Each call runs in its own transaction to isolate per-event commit/rollback.
     */
    @Transactional
    fun publishOne(event: Outbox) {
        val topic = topicFor(event.eventType)
        val partitionKey = event.aggregateId

        runCatching {
            kafkaTemplate.send(topic, partitionKey, event.payload).get()
            event.publishedAt = OffsetDateTime.now()
            outboxRepository.save(event)
            log.info("outbox.event.published eventId=${event.id} topic=$topic")
        }.onFailure { ex ->
            event.retryCount += 1
            event.lastError = ex.message?.take(MAX_ERROR_LENGTH)
            outboxRepository.save(event)
            log.warn("outbox.event.publish.failed eventId=${event.id} topic=$topic attempt=${event.retryCount} error=${ex.message}")
        }
    }

    private fun topicFor(eventType: String): String = when (eventType) {
        "link.lifecycle" -> TOPIC_LIFECYCLE
        "link.updated" -> TOPIC_UPDATED
        else -> {
            log.warn("outbox.unknown.event.type type=$eventType defaulting to link.lifecycle")
            TOPIC_LIFECYCLE
        }
    }
}
