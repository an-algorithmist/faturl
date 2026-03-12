/**
 * LinkServiceClient
 * Responsibility : Synchronous HTTP fallback to link-service for ownership bootstrap
 * Pattern used   : Adapter — wraps WebClient, surfaces typed responses or null for 404
 * Dependencies   : WebClient (spring-webflux), AppProperties
 */

package com.faturl.analyticsservice.client

import com.faturl.analyticsservice.config.AppProperties
import com.faturl.analyticsservice.exception.UnauthorizedException
import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import com.fasterxml.jackson.annotation.JsonProperty
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
import org.springframework.web.reactive.function.client.WebClient
import org.springframework.web.reactive.function.client.WebClientResponseException
import java.time.OffsetDateTime
import java.util.UUID

@JsonIgnoreProperties(ignoreUnknown = true)
data class LinkOwnerDto(
    @JsonProperty("code") val code: String,
    @JsonProperty("user_id") val userId: UUID,
    @JsonProperty("created_at") val createdAt: OffsetDateTime,
    @JsonProperty("is_binned") val isBinned: Boolean = false
)

@JsonIgnoreProperties(ignoreUnknown = true)
data class PageMeta(
    @JsonProperty("page") val page: Int,
    @JsonProperty("size") val size: Int,
    @JsonProperty("total_pages") val totalPages: Int,
    @JsonProperty("total_items") val totalItems: Int
)

@JsonIgnoreProperties(ignoreUnknown = true)
data class LinkOwnersPage(
    @JsonProperty("data") val data: List<LinkOwnerDto>,
    @JsonProperty("pagination") val pagination: PageMeta
)

@JsonIgnoreProperties(ignoreUnknown = true)
data class LinkDetailDto(
    @JsonProperty("code") val code: String,
    @JsonProperty("user_id") val userId: UUID,
    @JsonProperty("created_at") val createdAt: OffsetDateTime
)

@Component
class LinkServiceClient(
    private val webClient: WebClient,
    private val appProperties: AppProperties
) {

    private val log = LoggerFactory.getLogger(javaClass)

    /**
     * Resolves link ownership from link-service for a single code.
     * Used when link_owners table misses on an analytics query.
     * Returns null if the link does not exist (404).
     */
    fun getLinkDetail(code: String, bearerToken: String): LinkDetailDto? {
        return runCatching {
            webClient.get()
                .uri("/api/v1/links/{code}", code)
                .header("Authorization", bearerToken)
                .retrieve()
                .bodyToMono(LinkDetailDto::class.java)
                .block()
        }.getOrElse { ex ->
            when {
                ex is WebClientResponseException && ex.statusCode == HttpStatus.NOT_FOUND -> null
                // Spec N10: propagate 401 so the frontend can refresh the token and retry.
                ex is WebClientResponseException && ex.statusCode == HttpStatus.UNAUTHORIZED ->
                    throw UnauthorizedException("JWT token is expired or invalid. Please re-authenticate.")
                else -> {
                    log.warn("link.service.detail.failed code={} error={}", code, ex.message)
                    null
                }
            }
        }
    }

    /**
     * Paginates through all link owners from the internal endpoint.
     * Used for analytics bootstrap when link_owners table is empty.
     */
    /**
     * Paginates through all link owners using page/size (spec: page=1, size=1000).
     * Stops when page exceeds total_pages.
     */
    fun getAllLinkOwners(): List<LinkOwnerDto> {
        val result = mutableListOf<LinkOwnerDto>()
        var page = 1
        var totalPages = 1

        do {
            val currentPage = page
            val response = runCatching {
                webClient.get()
                    .uri { builder ->
                        builder.path("/internal/links/owners")
                            .queryParam("page", currentPage)
                            .queryParam("size", 1000)
                            .build()
                    }
                    .header("X-Internal-Secret", appProperties.internalSecret)
                    .retrieve()
                    .bodyToMono(LinkOwnersPage::class.java)
                    .block()
            }.getOrElse { ex ->
                log.warn("link.service.owners.failed page={} error={}", currentPage, ex.message)
                null
            } ?: break

            result.addAll(response.data)
            totalPages = response.pagination.totalPages
            page++
        } while (page <= totalPages)

        return result
    }
}
