/**
 * AutoPurgeScheduler
 * Responsibility : Hourly job that permanently purges links in the bin for > 7 days
 * Pattern used   : Scheduled batch delete with FOR UPDATE SKIP LOCKED — safe for multiple instances
 * Dependencies   : LinkRepository, LinkTagRepository, OutboxRepository, RedisService
 */

package com.faturl.linkservice.scheduler

import com.faturl.linkservice.service.LinkServiceImpl
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional
import com.faturl.linkservice.repository.LinkRepository
import java.time.OffsetDateTime

private const val BATCH_SIZE = 100
private const val BIN_GRACE_DAYS = 7L

@Component
class AutoPurgeScheduler(
    private val linkRepository: LinkRepository,
    private val linkServiceImpl: LinkServiceImpl
) {

    private val log = LoggerFactory.getLogger(AutoPurgeScheduler::class.java)

    /**
     * Runs every hour. Finds links in the bin for > 7 days and hard-deletes them in batches.
     * Uses FOR UPDATE SKIP LOCKED so multiple link-service instances process different batches.
     */
    @Scheduled(cron = "0 0 * * * *")
    @Transactional
    fun purgeExpiredBinLinks() {
        val threshold = OffsetDateTime.now().minusDays(BIN_GRACE_DAYS)
        var totalPurged = 0

        do {
            val batch = linkRepository.findExpiredBinnedForAutoPurge(threshold, BATCH_SIZE)
            batch.forEach { link ->
                runCatching { linkServiceImpl.purgeOne(link) }
                    .onFailure { ex ->
                        log.error("auto.purge.link.failed code=${link.code} error=${ex.message}")
                    }
            }
            totalPurged += batch.size
        } while (batch.size == BATCH_SIZE)

        if (totalPurged > 0) {
            log.info("auto.purge.complete count=$totalPurged")
        }
    }
}
