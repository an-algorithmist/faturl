/**
 * LinkOwner
 * Responsibility : JPA entity tracking link ownership and bin state for analytics authorization
 * Pattern used   : Projection of link-service state — populated by Kafka lifecycle events
 * Dependencies   : JPA, PostgreSQL
 */

package com.faturl.analyticsservice.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.OffsetDateTime
import java.util.UUID

@Entity
@Table(name = "link_owners")
class LinkOwner(

    @Id
    @Column(name = "code", nullable = false, updatable = false, length = 8)
    val code: String,

    @Column(name = "user_id", nullable = false, updatable = false)
    val userId: UUID,

    @Column(name = "created_at", nullable = false, updatable = false)
    val createdAt: OffsetDateTime,

    @Column(name = "deleted_at")
    var deletedAt: OffsetDateTime? = null
)
