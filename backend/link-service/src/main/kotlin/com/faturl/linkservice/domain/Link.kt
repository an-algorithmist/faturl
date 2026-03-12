/**
 * Link
 * Responsibility : JPA entity representing a shortened link row in the `links` table
 * Pattern used   : Repository pattern — domain type returned by repository layer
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
@Table(name = "links")
class Link(

    @Id
    @Column(name = "id", nullable = false, updatable = false)
    val id: UUID = UUID.randomUUID(),

    @Column(name = "code", nullable = false, unique = true, length = 8, updatable = false)
    val code: String,

    @Column(name = "long_url", nullable = false, columnDefinition = "text")
    var longUrl: String,

    @Column(name = "long_url_hash", nullable = false, length = 64)
    var longUrlHash: String,

    @Column(name = "user_id", nullable = false, updatable = false)
    val userId: UUID,

    @Column(name = "is_active", nullable = false)
    var isActive: Boolean = true,

    @Column(name = "expires_at")
    var expiresAt: OffsetDateTime? = null,

    @Column(name = "max_clicks")
    var maxClicks: Int? = null,

    @Column(name = "password_hash", length = 255)
    var passwordHash: String? = null,

    @Column(name = "created_at", nullable = false, updatable = false)
    val createdAt: OffsetDateTime = OffsetDateTime.now(),

    @Column(name = "updated_at", nullable = false)
    var updatedAt: OffsetDateTime = OffsetDateTime.now(),

    @Column(name = "deleted_at")
    var deletedAt: OffsetDateTime? = null
)
