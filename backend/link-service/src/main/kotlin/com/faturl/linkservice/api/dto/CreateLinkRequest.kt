/**
 * CreateLinkRequest
 * Responsibility : Input DTO for POST /api/v1/links — validated at controller boundary
 * Pattern used   : Input DTO separate from domain entity
 * Dependencies   : jakarta.validation
 */

package com.faturl.linkservice.api.dto

import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.OffsetDateTime

data class CreateLinkRequest(

    @field:Pattern(
        regexp = "^https?://.*",
        message = "long_url must be a well-formed HTTP or HTTPS URL"
    )
    val longUrl: String,

    val expiresAt: OffsetDateTime? = null,

    @field:Min(value = 1, message = "max_clicks must be greater than 0")
    val maxClicks: Int? = null,

    val password: String? = null,

    @field:Size(max = 10, message = "At most 10 tags are allowed")
    val tags: List<@Size(max = 50, message = "Each tag must be at most 50 characters") String> = emptyList(),

    val isActive: Boolean = true
)
