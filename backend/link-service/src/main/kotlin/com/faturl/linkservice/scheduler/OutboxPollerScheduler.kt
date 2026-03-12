/**
 * OutboxPollerScheduler
 * Responsibility : Poll the outbox table every 500ms and publish unpublished events to Kafka
 * Pattern used   : Scheduled poller with FOR UPDATE SKIP LOCKED — safe for multiple instances
 * Dependencies   : OutboxRepository, OutboxKafkaPublisher
 */

package com.faturl.linkservice.scheduler

import com.faturl.linkservice.kafka.OutboxKafkaPublisher
import com.faturl.linkservice.repository.OutboxRepository
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional
import java.time.OffsetDateTime

private const val BATCH_SIZE = 50
private const val STALE_PUBLISHED_DAYS = 1L

@Component
class OutboxPollerScheduler(
    private val outboxRepository: OutboxRepository,
    private val publisher: OutboxKafkaPublisher
) {

    private val log = LoggerFactory.getLogger(OutboxPollerScheduler::class.java)

    @Scheduled(fixedDelay = 500)
    @Transactional
    fun pollAndPublish() {
        val batch = outboxRepository.findUnpublishedForUpdate(BATCH_SIZE)
        if (batch.isEmpty()) return

        batch.forEach { publisher.publishOne(it) }
        log.debug("outbox.poll.complete batch=${batch.size}")
    }

    /**
     * Periodically prune successfully published events older than 1 day to prevent table bloat.
     */
    @Scheduled(cron = "0 0 * * * *")
    @Transactional
    fun prunePublished() {
        val cutoff = OffsetDateTime.now().minusDays(STALE_PUBLISHED_DAYS)
        val deleted = outboxRepository.deletePublishedBefore(cutoff)
        if (deleted > 0) log.info("outbox.pruned count=$deleted")
    }

    /**
     * Alert on permanently-failed events (retry_count >= 10) — these need manual review.
     */
    @Scheduled(cron = "0 */5 * * * *")
    fun alertOnPermanentlyFailed() {
        val count = outboxRepository.countByRetryCountGreaterThanEqual(10)
        if (count > 0) log.error("outbox.permanently.failed count=$count needs.manual.review=true")
    }
}
