/**
 * LinkClickTotalRepository
 * Responsibility : Queries for pre-aggregated click counts — used by batch endpoint
 * Pattern used   : Spring Data JPA
 * Dependencies   : JPA, PostgreSQL
 */

package com.faturl.analyticsservice.repository

import com.faturl.analyticsservice.domain.LinkClickTotal
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import java.util.UUID

interface LinkClickTotalRepository : JpaRepository<LinkClickTotal, String> {

    /**
     * Batch click counts for links owned by the requesting user that are not in the bin.
     * Reads from link_click_totals (sub-millisecond — no raw event scanning).
     */
    @Query("""
        SELECT t.code AS code, t.total_clicks AS totalClicks
        FROM link_click_totals t
        JOIN link_owners lo ON lo.code = t.code
        WHERE t.code IN :codes
          AND lo.user_id = :userId
          AND lo.deleted_at IS NULL
    """, nativeQuery = true)
    fun findBatchClicksForOwner(
        @Param("codes") codes: List<String>,
        @Param("userId") userId: UUID
    ): List<BatchClickProjection>

    fun deleteByCode(code: String)
}

interface BatchClickProjection {
    fun getCode(): String
    fun getTotalClicks(): Long?
}
