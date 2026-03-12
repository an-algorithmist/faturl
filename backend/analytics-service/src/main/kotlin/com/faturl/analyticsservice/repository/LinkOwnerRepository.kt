/**
 * LinkOwnerRepository
 * Responsibility : Queries for link_owners — authorization + bin state checks
 * Pattern used   : Spring Data JPA
 * Dependencies   : JPA, PostgreSQL
 */

package com.faturl.analyticsservice.repository

import com.faturl.analyticsservice.domain.LinkOwner
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import java.time.OffsetDateTime
import java.util.UUID

interface LinkOwnerRepository : JpaRepository<LinkOwner, String> {

    fun findByCode(code: String): LinkOwner?

    fun countByUserId(userId: UUID): Long

    @Modifying
    @Query("UPDATE LinkOwner lo SET lo.deletedAt = :deletedAt WHERE lo.code = :code")
    fun markBinned(@Param("code") code: String, @Param("deletedAt") deletedAt: OffsetDateTime): Int

    @Modifying
    @Query("UPDATE LinkOwner lo SET lo.deletedAt = NULL WHERE lo.code = :code")
    fun markRestored(@Param("code") code: String): Int

    fun deleteByCode(code: String): Int
}
