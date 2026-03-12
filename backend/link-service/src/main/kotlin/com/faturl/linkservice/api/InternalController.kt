/**
 * InternalController
 * Responsibility : Internal endpoints for service-to-service calls (not exposed via API gateway)
 * Pattern used   : Internal API secured via shared secret header, not JWT
 * Dependencies   : LinkService, AppProperties
 */

package com.faturl.linkservice.api

import com.faturl.linkservice.api.dto.InternalLinkOwnerDto
import com.faturl.linkservice.api.dto.PagedResponse
import com.faturl.linkservice.config.AppProperties
import com.faturl.linkservice.exception.UnauthorizedException
import com.faturl.linkservice.service.LinkService
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/internal")
class InternalController(
    private val linkService: LinkService,
    private val appProperties: AppProperties
) {

    // Used by analytics-service on startup to bootstrap link_owners if Kafka events have expired.
    // Traefik blocks /internal/ at the gateway as defense-in-depth.
    @GetMapping("/links/owners")
    fun listOwners(
        @RequestParam(defaultValue = "1") page: Int,
        @RequestParam(defaultValue = "1000") size: Int,
        request: HttpServletRequest
    ): ResponseEntity<PagedResponse<InternalLinkOwnerDto>> {
        val secret = request.getHeader("X-Internal-Secret")
            ?: throw UnauthorizedException("Missing X-Internal-Secret header.")
        if (secret != appProperties.internalSecret) {
            throw UnauthorizedException("Invalid internal secret.")
        }
        return ResponseEntity.ok(linkService.listOwners(page, size))
    }
}
