/**
 * LinkRepository
 * Responsibility : All database queries for the links table — returns domain types
 * Pattern used   : Spring Data JPA with native queries for SKIP LOCKED
 * Dependencies   : JPA, PostgreSQL
 */

package com.faturl.linkservice.repository

import com.faturl.linkservice.domain.Link
import org.springframework.data.domain.Page
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import java.time.OffsetDateTime
import java.util.UUID

interface LinkRepository : JpaRepository<Link, UUID> {

    fun findByCode(code: String): Link?

    fun findByCodeAndDeletedAtIsNull(code: String): Link?

    fun findByCodeAndUserId(code: String, userId: UUID): Link?

    fun findByUserIdAndLongUrlHashAndDeletedAtIsNull(userId: UUID, longUrlHash: String): Link?

    // Status filter queries for the listing endpoint
    @Query("""
        SELECT l FROM Link l WHERE l.userId = :userId
          AND l.isActive = true AND l.deletedAt IS NULL
          AND (:q IS NULL OR LOWER(l.longUrl) LIKE LOWER(CONCAT('%', CAST(:q AS string), '%'))
               OR LOWER(l.code) LIKE LOWER(CONCAT('%', CAST(:q AS string), '%')))
    """)
    fun findActiveByUserId(
        @Param("userId") userId: UUID,
        @Param("q") q: String?,
        pageable: Pageable
    ): Page<Link>

    @Query("""
        SELECT l FROM Link l WHERE l.userId = :userId
          AND l.isActive = false AND l.deletedAt IS NULL
          AND (:q IS NULL OR LOWER(l.longUrl) LIKE LOWER(CONCAT('%', CAST(:q AS string), '%'))
               OR LOWER(l.code) LIKE LOWER(CONCAT('%', CAST(:q AS string), '%')))
    """)
    fun findDisabledByUserId(
        @Param("userId") userId: UUID,
        @Param("q") q: String?,
        pageable: Pageable
    ): Page<Link>

    @Query("""
        SELECT l FROM Link l WHERE l.userId = :userId
          AND l.expiresAt < :now AND l.deletedAt IS NULL
          AND (:q IS NULL OR LOWER(l.longUrl) LIKE LOWER(CONCAT('%', CAST(:q AS string), '%'))
               OR LOWER(l.code) LIKE LOWER(CONCAT('%', CAST(:q AS string), '%')))
    """)
    fun findExpiredByUserId(
        @Param("userId") userId: UUID,
        @Param("now") now: OffsetDateTime,
        @Param("q") q: String?,
        pageable: Pageable
    ): Page<Link>

    @Query("""
        SELECT l FROM Link l WHERE l.userId = :userId
          AND l.deletedAt IS NOT NULL
          AND (:q IS NULL OR LOWER(l.longUrl) LIKE LOWER(CONCAT('%', CAST(:q AS string), '%'))
               OR LOWER(l.code) LIKE LOWER(CONCAT('%', CAST(:q AS string), '%')))
    """)
    fun findDeletedByUserId(
        @Param("userId") userId: UUID,
        @Param("q") q: String?,
        pageable: Pageable
    ): Page<Link>

    @Query("""
        SELECT l FROM Link l WHERE l.userId = :userId
          AND (:q IS NULL OR LOWER(l.longUrl) LIKE LOWER(CONCAT('%', CAST(:q AS string), '%'))
               OR LOWER(l.code) LIKE LOWER(CONCAT('%', CAST(:q AS string), '%')))
    """)
    fun findAllByUserId(
        @Param("userId") userId: UUID,
        @Param("q") q: String?,
        pageable: Pageable
    ): Page<Link>

    // Tag filter variants — join through link_tags
    @Query("""
        SELECT DISTINCT l FROM Link l JOIN LinkTag t ON t.linkId = l.id
        WHERE l.userId = :userId AND l.deletedAt IS NULL
          AND t.tag IN :tags
    """)
    fun findByUserIdAndTagsIn(
        @Param("userId") userId: UUID,
        @Param("tags") tags: List<String>,
        pageable: Pageable
    ): Page<Link>

    // FOR UPDATE SKIP LOCKED — used for empty-bin batch and auto-purge scheduler
    @Query(
        value = """
            SELECT * FROM links
            WHERE user_id = :userId AND deleted_at IS NOT NULL
            LIMIT :limit
            FOR UPDATE SKIP LOCKED
        """,
        nativeQuery = true
    )
    fun findBinnedForUpdate(@Param("userId") userId: UUID, @Param("limit") limit: Int): List<Link>

    @Query(
        value = """
            SELECT * FROM links
            WHERE deleted_at IS NOT NULL
              AND deleted_at < :threshold
            LIMIT :limit
            FOR UPDATE SKIP LOCKED
        """,
        nativeQuery = true
    )
    fun findExpiredBinnedForAutoPurge(
        @Param("threshold") threshold: OffsetDateTime,
        @Param("limit") limit: Int
    ): List<Link>

    fun countByUserIdAndDeletedAtIsNotNull(userId: UUID): Long

    // Internal owners endpoint
    @Query("SELECT l FROM Link l WHERE l.deletedAt IS NULL")
    fun findAllActive(pageable: Pageable): Page<Link>
}
