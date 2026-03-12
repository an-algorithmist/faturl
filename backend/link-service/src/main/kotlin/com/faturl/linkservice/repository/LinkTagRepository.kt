/**
 * LinkTagRepository
 * Responsibility : All database queries for the link_tags table
 * Pattern used   : Spring Data JPA repository
 * Dependencies   : JPA, PostgreSQL
 */

package com.faturl.linkservice.repository

import com.faturl.linkservice.domain.LinkTag
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import java.util.UUID

interface LinkTagRepository : JpaRepository<LinkTag, UUID> {

    @Query("SELECT t.tag FROM LinkTag t WHERE t.linkId = :linkId")
    fun findTagNamesByLinkId(@Param("linkId") linkId: UUID): List<String>

    @Modifying
    @Query("DELETE FROM LinkTag t WHERE t.linkId = :linkId")
    fun deleteByLinkId(@Param("linkId") linkId: UUID)

    @Query("SELECT t FROM LinkTag t WHERE t.linkId IN :linkIds")
    fun findTagsByLinkIds(@Param("linkIds") linkIds: List<UUID>): List<LinkTag>
}
