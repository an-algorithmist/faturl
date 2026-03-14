/**
 * OwnershipValidator
 * Responsibility : Resolve and authorize link ownership before analytics queries
 * Pattern used   : Service helper — DB-first lookup, HTTP sync fallback, typed exceptions
 * Dependencies   : LinkOwnerRepository, LinkServiceClient
 */

package com.faturl.analyticsservice.service

import com.faturl.analyticsservice.client.LinkOwnerDto
import com.faturl.analyticsservice.client.LinkServiceClient
import com.faturl.analyticsservice.domain.LinkOwner
import com.faturl.analyticsservice.exception.ForbiddenException
import com.faturl.analyticsservice.exception.NotFoundException
import com.faturl.analyticsservice.repository.LinkOwnerRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

@Component
class OwnershipValidator(
    private val linkOwnerRepository: LinkOwnerRepository,
    private val linkServiceClient: LinkServiceClient
) {

    private val log = LoggerFactory.getLogger(javaClass)

    /**
     * Validates that [requestingUserId] owns the link identified by [code].
     *
     * @throws NotFoundException  if the link does not exist in either DB or link-service
     * @throws ForbiddenException if the link is binned
     * @throws ForbiddenException if requestingUserId does not match the owner
     */
    @Transactional
    fun validate(code: String, requestingUserId: UUID, bearerToken: String): LinkOwner {
        var owner = linkOwnerRepository.findByCode(code)

        if (owner == null) {
            owner = syncFromLinkService(code, bearerToken)
                ?: throw NotFoundException("Link not found: $code")
        }

        if (owner.userId != requestingUserId) {
            throw ForbiddenException("You do not own this link.")
        }

        if (owner.deletedAt != null) {
            throw ForbiddenException("Link is in the recycle bin. Restore it to view analytics.")
        }

        return owner
    }

    private fun syncFromLinkService(code: String, bearerToken: String): LinkOwner? {
        val dto = linkServiceClient.getLinkDetail(code, bearerToken) ?: return null
        return runCatching {
            linkOwnerRepository.upsertOwnerState(
                code = dto.code,
                userId = dto.userId,
                createdAt = dto.createdAt,
                deletedAt = null
            )
            linkOwnerRepository.findByCode(dto.code) ?: LinkOwner(
                code = dto.code,
                userId = dto.userId,
                createdAt = dto.createdAt
            )
        }.getOrElse { ex ->
            log.warn("link.owner.sync.save_failed code={} error={}", code, ex.message)
            LinkOwner(code = dto.code, userId = dto.userId, createdAt = dto.createdAt)
        }
    }

    /**
     * Bootstrap: if link_owners is empty, fetch all owners from link-service.
     */
    @Transactional
    fun bootstrapIfEmpty() {
        if (linkOwnerRepository.count() > 0) return

        log.info("link.owners.bootstrap.start")
        val dtos: List<LinkOwnerDto> = linkServiceClient.getAllLinkOwners()
        val owners = dtos.map { dto ->
            LinkOwner(
                code = dto.code,
                userId = dto.userId,
                createdAt = dto.createdAt,
                deletedAt = if (dto.isBinned) dto.createdAt else null
            )
        }
        linkOwnerRepository.saveAll(owners)
        log.info("link.owners.bootstrap.complete count={}", owners.size)
    }

    /**
     * Periodically reconciles link_owners from link-service internal owners endpoint.
     * This heals partial projection gaps after historical event loss/restarts.
     */
    @Transactional
    fun reconcileOwnersSnapshot() {
        val dtos: List<LinkOwnerDto> = linkServiceClient.getAllLinkOwners()
        if (dtos.isEmpty()) {
            log.info("link.owners.reconcile.skipped reason=empty_snapshot")
            return
        }

        dtos.forEach { dto ->
            linkOwnerRepository.upsertOwnerState(
                code = dto.code,
                userId = dto.userId,
                createdAt = dto.createdAt,
                deletedAt = if (dto.isBinned) dto.createdAt else null
            )
        }

        log.info("link.owners.reconcile.complete count={}", dtos.size)
    }
}
