/**
 * LinkTag
 * Responsibility : JPA entity representing a tag row in the `link_tags` table
 * Pattern used   : Repository pattern — no bidirectional JPA relationship to avoid N+1
 * Dependencies   : JPA, PostgreSQL
 */

package com.faturl.linkservice.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.OffsetDateTime
import java.util.UUID

@Entity
@Table(name = "link_tags")
class LinkTag(

    @Id
    @Column(name = "id", nullable = false, updatable = false)
    val id: UUID = UUID.randomUUID(),

    @Column(name = "link_id", nullable = false, updatable = false)
    val linkId: UUID,

    @Column(name = "tag", nullable = false, length = 50)
    val tag: String,

    @Column(name = "created_at", nullable = false, updatable = false)
    val createdAt: OffsetDateTime = OffsetDateTime.now()
)
