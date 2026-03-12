/**
 * EmptyBinResponse
 * Responsibility : Response body for DELETE /api/v1/links/bin
 * Pattern used   : Output DTO
 * Dependencies   : None
 */

package com.faturl.linkservice.api.dto

data class EmptyBinResponse(
    val purgedCount: Int,
    val remainingCount: Long
)
