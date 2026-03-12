/**
 * LinkMapper
 * Responsibility : Convert Link domain entity + tags into LinkResponse DTOs
 * Pattern used   : Stateless mapper; extracted to keep service under 200 lines
 * Dependencies   : AppProperties (baseUrl)
 */

package com.faturl.linkservice.service

import com.faturl.linkservice.api.dto.InternalLinkOwnerDto
import com.faturl.linkservice.api.dto.LinkResponse
import com.faturl.linkservice.config.AppProperties
import com.faturl.linkservice.domain.Link
import org.springframework.stereotype.Component
import java.time.OffsetDateTime

private const val BIN_GRACE_DAYS = 7L

@Component
class LinkMapper(private val appProperties: AppProperties) {

    /**
     * @param link   the domain entity
     * @param tags   pre-loaded tag names for this link
     */
    fun toResponse(link: Link, tags: List<String>): LinkResponse {
        val autoPurgeAt = link.deletedAt?.plusDays(BIN_GRACE_DAYS)

        return LinkResponse(
            id = link.id,
            code = link.code,
            shortUrl = "${appProperties.baseUrl}/${link.code}",
            longUrl = link.longUrl,
            isActive = link.isActive,
            expiresAt = link.expiresAt,
            maxClicks = link.maxClicks,
            isPasswordProtected = link.passwordHash != null,
            tags = tags,
            createdAt = link.createdAt,
            updatedAt = link.updatedAt,
            deletedAt = link.deletedAt,
            autoPurgeAt = autoPurgeAt
        )
    }

    fun toInternalOwnerDto(link: Link): InternalLinkOwnerDto = InternalLinkOwnerDto(
        code = link.code,
        userId = link.userId,
        createdAt = link.createdAt
    )
}
