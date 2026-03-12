/**
 * PurgeQueueScheduler
 * Responsibility : Drains purge_queue — batch-deletes click_events in chunks of 5,000
 * Pattern used   : Scheduled task with FOR UPDATE SKIP LOCKED for concurrent safety.
 *                  PurgeOperations holds all @Transactional methods so each batch runs
 *                  in its own committed transaction — avoids holding a connection during sleep.
 * Dependencies   : PurgeQueueRepository, ClickEventRepository, LinkClickTotalRepository
 */

package com.faturl.analyticsservice.scheduler

import com.faturl.analyticsservice.repository.ClickEventRepository
import com.faturl.analyticsservice.repository.LinkClickTotalRepository
import com.faturl.analyticsservice.repository.PurgeQueueRepository
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional

private const val PURGE_BATCH_SIZE = 5_000
private const val PURGE_SLEEP_MS = 100L

/**
 * Holds all transactional operations for the purge worker.
 * Separate component allows @Transactional(REQUIRES_NEW) to work without self-injection.
 */
@Component
class PurgeOperations(
    private val purgeQueueRepository: PurgeQueueRepository,
    private val clickEventRepository: ClickEventRepository,
    private val linkClickTotalRepository: LinkClickTotalRepository
) {

    /** Acquires the next purge job under FOR UPDATE SKIP LOCKED — returns null if queue is empty. */
    @Transactional
    fun acquireNextJob(): String? = purgeQueueRepository.findNextJob()?.code

    /** Deletes one batch of click_events in its own committed transaction. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    fun deleteBatch(code: String): Int =
        clickEventRepository.deleteByCodeBatch(code, PURGE_BATCH_SIZE)

    /**
     * Called after all batches finish — removes the job from purge_queue and
     * deletes the pre-aggregated totals (spec: purge worker owns this cleanup).
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    fun finalizePurge(code: String) {
        purgeQueueRepository.deleteById(code)
        linkClickTotalRepository.deleteByCode(code)
    }
}

@Component
class PurgeQueueScheduler(private val ops: PurgeOperations) {

    private val log = LoggerFactory.getLogger(javaClass)

    @Scheduled(fixedDelayString = "\${app.scheduler.purge-delay-ms:10000}")
    fun processPurgeQueue() {
        val code = ops.acquireNextJob() ?: return

        var totalDeleted = 0
        try {
            var deleted: Int
            do {
                deleted = ops.deleteBatch(code)
                totalDeleted += deleted
                if (deleted == PURGE_BATCH_SIZE) {
                    Thread.sleep(PURGE_SLEEP_MS)
                }
            } while (deleted == PURGE_BATCH_SIZE)

            ops.finalizePurge(code)
            log.info("purge.queue.completed code={} deleted={}", code, totalDeleted)
        } catch (ex: Exception) {
            log.error("purge.queue.failed code={} deleted={} error={}", code, totalDeleted, ex.message)
        }
    }
}
