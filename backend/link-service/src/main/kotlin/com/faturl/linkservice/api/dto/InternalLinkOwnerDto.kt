/**
 * InternalLinkOwnerDto
 * Responsibility : Response shape for GET /internal/links/owners (analytics-service bootstrap)
 * Pattern used   : Internal-only output DTO
 * Dependencies   : None
 */

package com.faturl.linkservice.api.dto

import java.time.OffsetDateTime
import java.util.UUID

data class InternalLinkOwnerDto(
    val code: String,
    val userId: UUID,
    val createdAt: OffsetDateTime
)
