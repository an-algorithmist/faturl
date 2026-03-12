/**
 * PurgeQueueRepository
 * Responsibility : Work queue for deferred click_events deletion
 * Pattern used   : Spring Data JPA with FOR UPDATE SKIP LOCKED for concurrent workers
 * Dependencies   : JPA, PostgreSQL
 */

package com.faturl.analyticsservice.repository

import com.faturl.analyticsservice.domain.PurgeQueue
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query

interface PurgeQueueRepository : JpaRepository<PurgeQueue, String> {

    /**
     * Selects one purge job at a time, skipping locked rows so concurrent scheduler
     * instances do not process the same code simultaneously.
     */
    @Query(
        value = "SELECT * FROM purge_queue ORDER BY queued_at FOR UPDATE SKIP LOCKED LIMIT 1",
        nativeQuery = true
    )
    fun findNextJob(): PurgeQueue?

    fun existsByCode(code: String): Boolean
}
