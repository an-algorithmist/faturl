/**
 * OutboxRepository
 * Responsibility : All queries for the outbox table — polling with SKIP LOCKED
 * Pattern used   : Transactional Outbox — native query for FOR UPDATE SKIP LOCKED
 * Dependencies   : JPA, PostgreSQL
 */

package com.faturl.linkservice.repository

import com.faturl.linkservice.domain.Outbox
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import java.time.OffsetDateTime
import java.util.UUID

interface OutboxRepository : JpaRepository<Outbox, UUID> {

    @Query(
        value = """
            SELECT * FROM outbox
            WHERE published_at IS NULL AND retry_count < 10
            ORDER BY created_at
            LIMIT :limit
            FOR UPDATE SKIP LOCKED
        """,
        nativeQuery = true
    )
    fun findUnpublishedForUpdate(@Param("limit") limit: Int): List<Outbox>

    @Modifying
    @Query("""
        DELETE FROM Outbox o
        WHERE o.publishedAt IS NOT NULL
          AND o.publishedAt < :before
    """)
    fun deletePublishedBefore(@Param("before") before: OffsetDateTime): Int

    fun countByRetryCountGreaterThanEqual(retryCount: Int): Long
}
