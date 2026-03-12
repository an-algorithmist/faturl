/**
 * LinkController
 * Responsibility : HTTP handlers for /api/v1/links — validates input, delegates to service, returns responses
 * Pattern used   : Controller layer — no business logic, no direct DB calls
 * Dependencies   : LinkService, JWT authentication principal
 */

package com.faturl.linkservice.api

import com.fasterxml.jackson.databind.JsonNode
import com.faturl.linkservice.api.dto.*
import com.faturl.linkservice.service.LinkService
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.validation.annotation.Validated
import org.springframework.web.bind.annotation.*
import java.util.UUID

@RestController
@RequestMapping("/api/v1/links")
@Validated
class LinkController(private val linkService: LinkService) {

    @PostMapping
    fun createLink(
        @RequestBody @Valid request: CreateLinkRequest,
        @AuthenticationPrincipal jwt: Jwt
    ): ResponseEntity<LinkResponse> {
        val (response, isNew) = linkService.createLink(request, userId(jwt))
        return if (isNew) ResponseEntity.status(HttpStatus.CREATED).body(response)
        else ResponseEntity.ok(response)
    }

    @GetMapping
    fun listLinks(
        @RequestParam(required = false) q: String?,
        @RequestParam(required = false, name = "tag") tags: List<String> = emptyList(),
        @RequestParam(defaultValue = "active") status: LinkStatus,
        @RequestParam(defaultValue = "1") @Min(1) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int,
        @RequestParam(defaultValue = "created_at") sort: SortField,
        @RequestParam(defaultValue = "desc") order: SortOrder,
        @AuthenticationPrincipal jwt: Jwt
    ): ResponseEntity<PagedResponse<LinkResponse>> {
        val query = LinkListQuery(q = q, tags = tags, status = status, page = page, size = size, sort = sort, order = order)
        return ResponseEntity.ok(linkService.listLinks(query, userId(jwt)))
    }

    @GetMapping("/{code}")
    fun getLink(
        @PathVariable code: String,
        @AuthenticationPrincipal jwt: Jwt
    ): ResponseEntity<LinkResponse> = ResponseEntity.ok(linkService.getLink(code, userId(jwt)))

    @PatchMapping("/{code}")
    fun patchLink(
        @PathVariable code: String,
        @RequestBody patch: Map<String, JsonNode>,
        @AuthenticationPrincipal jwt: Jwt
    ): ResponseEntity<LinkResponse> = ResponseEntity.ok(linkService.patchLink(code, userId(jwt), patch))

    @DeleteMapping("/{code}")
    fun deleteLink(
        @PathVariable code: String,
        @AuthenticationPrincipal jwt: Jwt
    ): ResponseEntity<Void> {
        linkService.deleteLink(code, userId(jwt))
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/{code}/restore")
    fun restoreLink(
        @PathVariable code: String,
        @AuthenticationPrincipal jwt: Jwt
    ): ResponseEntity<LinkResponse> = ResponseEntity.ok(linkService.restoreLink(code, userId(jwt)))

    @DeleteMapping("/{code}/permanent")
    fun permanentDelete(
        @PathVariable code: String,
        @AuthenticationPrincipal jwt: Jwt
    ): ResponseEntity<Void> {
        linkService.permanentDeleteLink(code, userId(jwt))
        return ResponseEntity.noContent().build()
    }

    @DeleteMapping("/bin")
    fun emptyBin(
        @RequestParam(defaultValue = "100") @Min(1) @Max(500) limit: Int,
        @AuthenticationPrincipal jwt: Jwt
    ): ResponseEntity<EmptyBinResponse> = ResponseEntity.ok(linkService.emptyBin(userId(jwt), limit))

    private fun userId(jwt: Jwt): UUID = UUID.fromString(jwt.subject)
}
