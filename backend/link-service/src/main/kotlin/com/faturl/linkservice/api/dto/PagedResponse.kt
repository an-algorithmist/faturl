/**
 * PagedResponse
 * Responsibility : Generic paginated response wrapper matching the API contract shape
 * Pattern used   : Generic DTO for consistent pagination metadata
 * Dependencies   : None
 */

package com.faturl.linkservice.api.dto

data class PagedResponse<T>(
    val data: List<T>,
    val pagination: PaginationMeta
)

data class PaginationMeta(
    val page: Int,
    val size: Int,
    val totalItems: Long,
    val totalPages: Int
)
