/**
 * LinkListQuery
 * Responsibility : Query parameter model for GET /api/v1/links
 * Pattern used   : Value object for validated query parameters
 * Dependencies   : jakarta.validation
 */

package com.faturl.linkservice.api.dto

import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min

enum class LinkStatus { ACTIVE, DISABLED, EXPIRED, DELETED, ALL }

enum class SortField { CREATED_AT, UPDATED_AT }

enum class SortOrder { ASC, DESC }

data class LinkListQuery(
    val q: String? = null,
    val tags: List<String> = emptyList(),
    val status: LinkStatus = LinkStatus.ACTIVE,
    @field:Min(1) val page: Int = 1,
    @field:Min(1) @field:Max(100) val size: Int = 20,
    val sort: SortField = SortField.CREATED_AT,
    val order: SortOrder = SortOrder.DESC
)
