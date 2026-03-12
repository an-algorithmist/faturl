/**
 * LinkService
 * Responsibility : Business logic contract for all link operations
 * Pattern used   : Service layer interface — controllers depend on this, not on the implementation
 * Dependencies   : None
 */

package com.faturl.linkservice.service

import com.faturl.linkservice.api.dto.CreateLinkRequest
import com.faturl.linkservice.api.dto.EmptyBinResponse
import com.faturl.linkservice.api.dto.InternalLinkOwnerDto
import com.faturl.linkservice.api.dto.LinkListQuery
import com.faturl.linkservice.api.dto.LinkResponse
import com.faturl.linkservice.api.dto.PagedResponse
import com.fasterxml.jackson.databind.JsonNode
import java.util.UUID

interface LinkService {

    /**
     * Create a new short link, or return the existing one if a dedup match exists.
     * @return Pair<LinkResponse, isNewlyCreated>
     */
    fun createLink(request: CreateLinkRequest, userId: UUID): Pair<LinkResponse, Boolean>

    fun listLinks(query: LinkListQuery, userId: UUID): PagedResponse<LinkResponse>

    fun getLink(code: String, userId: UUID): LinkResponse

    /**
     * Partial update. Fields present in `patch` are applied; absent fields are unchanged.
     * JSON `null` for expires_at, max_clicks, or password removes those constraints.
     */
    fun patchLink(code: String, userId: UUID, patch: Map<String, JsonNode>): LinkResponse

    fun deleteLink(code: String, userId: UUID)

    fun restoreLink(code: String, userId: UUID): LinkResponse

    fun permanentDeleteLink(code: String, userId: UUID)

    fun emptyBin(userId: UUID, limit: Int): EmptyBinResponse

    fun listOwners(page: Int, size: Int): PagedResponse<InternalLinkOwnerDto>
}
