/**
 * LinkResponse
 * Responsibility : Output DTO for all link endpoints — never exposes password_hash
 * Pattern used   : Output DTO separate from domain entity
 * Dependencies   : None
 */

package com.faturl.linkservice.api.dto

import java.time.OffsetDateTime
import java.util.UUID

data class LinkResponse(
    val id: UUID,
    val code: String,
    val shortUrl: String,
    val longUrl: String,
    val isActive: Boolean,
    val expiresAt: OffsetDateTime?,
    val maxClicks: Int?,
    val isPasswordProtected: Boolean,
    val tags: List<String>,
    val createdAt: OffsetDateTime,
    val updatedAt: OffsetDateTime,
    val deletedAt: OffsetDateTime?,
    val autoPurgeAt: OffsetDateTime?
)
