/**
 * LinkServiceImpl
 * Responsibility : Full business logic for link CRUD, lifecycle operations, and outbox writes
 * Pattern used   : Service layer — calls repository and Redis; writes outbox in same transaction
 * Dependencies   : LinkRepository, LinkTagRepository, OutboxRepository, SnowflakeIdGenerator,
 *                  RedisService, BCryptPasswordEncoder, LinkMapper
 */

package com.faturl.linkservice.service

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.faturl.linkservice.api.dto.*
import com.faturl.linkservice.domain.Link
import com.faturl.linkservice.domain.LinkTag
import com.faturl.linkservice.domain.Outbox
import com.faturl.linkservice.exception.*
import com.faturl.linkservice.redis.RedisService
import com.faturl.linkservice.repository.LinkRepository
import com.faturl.linkservice.repository.LinkTagRepository
import com.faturl.linkservice.repository.OutboxRepository
import com.faturl.linkservice.snowflake.SnowflakeIdGenerator
import org.slf4j.LoggerFactory
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.data.domain.PageRequest
import org.springframework.data.domain.Sort
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.security.MessageDigest
import java.time.OffsetDateTime
import java.util.UUID

@Service
class LinkServiceImpl(
    private val linkRepository: LinkRepository,
    private val linkTagRepository: LinkTagRepository,
    private val outboxRepository: OutboxRepository,
    private val snowflake: SnowflakeIdGenerator,
    private val redisService: RedisService,
    private val passwordEncoder: BCryptPasswordEncoder,
    private val mapper: LinkMapper,
    private val objectMapper: ObjectMapper
) : LinkService {

    private val log = LoggerFactory.getLogger(LinkServiceImpl::class.java)

    @Transactional
    override fun createLink(request: CreateLinkRequest, userId: UUID): Pair<LinkResponse, Boolean> {
        if (!redisService.checkAndIncrementCreateRateLimit(userId.toString())) {
            throw TooManyRequestsException("Rate limit exceeded. Try again later.")
        }

        val urlHash = sha256(request.longUrl)
        linkRepository.findByUserIdAndLongUrlHashAndDeletedAtIsNull(userId, urlHash)?.let { existing ->
            val tags = linkTagRepository.findTagNamesByLinkId(existing.id)
            return Pair(mapper.toResponse(existing, tags), false)
        }

        val code = snowflake.nextCode()
        val passwordHash = request.password?.let { passwordEncoder.encode(it) }
        val link = Link(
            code = code,
            longUrl = request.longUrl,
            longUrlHash = urlHash,
            userId = userId,
            isActive = request.isActive,
            expiresAt = request.expiresAt,
            maxClicks = request.maxClicks,
            passwordHash = passwordHash
        )

        return try {
            linkRepository.save(link)
            saveTags(link.id, request.tags)
            outboxRepository.save(buildLifecycleOutbox(code, "created", userId, link.createdAt, link.longUrl))
            log.info("link.created code=$code userId=$userId")
            redisService.warmLinkCache(link, passwordHash)
            redisService.initClicksCounter(code)
            Pair(mapper.toResponse(link, request.tags), true)
        } catch (ex: DataIntegrityViolationException) {
            // Dedup race: concurrent insert won — retry SELECT and return existing
            val existing = linkRepository.findByUserIdAndLongUrlHashAndDeletedAtIsNull(userId, urlHash)
                ?: throw ex
            val tags = linkTagRepository.findTagNamesByLinkId(existing.id)
            Pair(mapper.toResponse(existing, tags), false)
        }
    }

    override fun listLinks(query: LinkListQuery, userId: UUID): PagedResponse<LinkResponse> {
        val sort = Sort.by(
            if (query.order == SortOrder.ASC) Sort.Direction.ASC else Sort.Direction.DESC,
            if (query.sort == SortField.UPDATED_AT) "updatedAt" else "createdAt"
        )
        val pageable = PageRequest.of(query.page - 1, query.size, sort)

        val page = if (query.tags.isNotEmpty()) {
            linkRepository.findByUserIdAndTagsIn(userId, query.tags, pageable)
        } else {
            when (query.status) {
                LinkStatus.ACTIVE -> linkRepository.findActiveByUserId(userId, query.q, pageable)
                LinkStatus.DISABLED -> linkRepository.findDisabledByUserId(userId, query.q, pageable)
                LinkStatus.EXPIRED -> linkRepository.findExpiredByUserId(userId, OffsetDateTime.now(), query.q, pageable)
                LinkStatus.DELETED -> linkRepository.findDeletedByUserId(userId, query.q, pageable)
                LinkStatus.ALL -> linkRepository.findAllByUserId(userId, query.q, pageable)
            }
        }

        val tagsByLink = fetchTagMap(page.content.map { it.id })
        val items = page.content.map { mapper.toResponse(it, tagsByLink[it.id] ?: emptyList()) }
        return PagedResponse(items, PaginationMeta(query.page, query.size, page.totalElements, page.totalPages))
    }

    override fun getLink(code: String, userId: UUID): LinkResponse {
        val link = requireOwned(code, userId)
        val tags = linkTagRepository.findTagNamesByLinkId(link.id)
        return mapper.toResponse(link, tags)
    }

    @Transactional
    override fun patchLink(code: String, userId: UUID, patch: Map<String, JsonNode>): LinkResponse {
        val link = requireOwnedAndNotBinned(code, userId)
        applyPatchFields(link, patch)
        outboxRepository.save(buildUpdatedOutbox(code, patch.keys.toList(), link.updatedAt))
        return try {
            val saved = linkRepository.saveAndFlush(link)
            log.info("link.updated code=$code userId=$userId fields=${patch.keys}")
            redisService.evictLinkCache(code)
            redisService.warmLinkCache(saved, saved.passwordHash)
            val tags = linkTagRepository.findTagNamesByLinkId(link.id)
            mapper.toResponse(saved, tags)
        } catch (ex: DataIntegrityViolationException) {
            val existingLink = linkRepository.findByUserIdAndLongUrlHashAndDeletedAtIsNull(link.userId, link.longUrlHash)
            throw ConflictException(
                "You already have an active link pointing to this URL.",
                mapOf("existing_code" to (existingLink?.code ?: "unknown"))
            )
        }
    }

    @Transactional
    override fun deleteLink(code: String, userId: UUID) {
        val link = linkRepository.findByCodeAndUserId(code, userId)
            ?: throw NotFoundException("Link not found.")
        if (link.deletedAt != null) return // Already in bin — idempotent
        link.deletedAt = OffsetDateTime.now()
        link.isActive = false
        link.updatedAt = OffsetDateTime.now()
        linkRepository.save(link)
        outboxRepository.save(buildLifecycleOutbox(code, "binned", userId, link.deletedAt!!))
        redisService.evictLinkCache(code)
        log.info("link.binned code=$code userId=$userId")
    }

    @Transactional
    override fun restoreLink(code: String, userId: UUID): LinkResponse {
        val link = requireOwned(code, userId)
        if (link.deletedAt == null) throw UnprocessableEntityException("Link is not in the bin.")
        link.deletedAt = null
        link.isActive = true
        link.updatedAt = OffsetDateTime.now()
        linkRepository.save(link)
        outboxRepository.save(buildLifecycleOutbox(code, "restored", userId, link.updatedAt))
        redisService.warmLinkCache(link, link.passwordHash)
        log.info("link.restored code=$code userId=$userId")
        val tags = linkTagRepository.findTagNamesByLinkId(link.id)
        return mapper.toResponse(link, tags)
    }

    @Transactional
    override fun permanentDeleteLink(code: String, userId: UUID) {
        val link = requireOwned(code, userId)
        if (link.deletedAt == null) throw UnprocessableEntityException("Soft-delete the link before permanently deleting it.")
        linkTagRepository.deleteByLinkId(link.id)
        linkRepository.delete(link)
        outboxRepository.save(buildLifecycleOutbox(code, "purged", userId, OffsetDateTime.now()))
        redisService.evictLinkCache(code)
        redisService.deleteClicksCounter(code)
        log.info("link.purged code=$code userId=$userId")
    }

    @Transactional
    override fun emptyBin(userId: UUID, limit: Int): EmptyBinResponse {
        val links = linkRepository.findBinnedForUpdate(userId, limit)
        links.forEach { purgeOne(it) }
        val remaining = linkRepository.countByUserIdAndDeletedAtIsNotNull(userId)
        return EmptyBinResponse(links.size, remaining)
    }

    override fun listOwners(page: Int, size: Int): PagedResponse<InternalLinkOwnerDto> {
        val pageable = PageRequest.of(page - 1, size, Sort.by("createdAt").ascending())
        val result = linkRepository.findAllActive(pageable)
        return PagedResponse(
            data = result.content.map { mapper.toInternalOwnerDto(it) },
            pagination = PaginationMeta(page, size, result.totalElements, result.totalPages)
        )
    }

    // ── Private helpers ─────────────────────────────────────────────────────

    private fun requireOwned(code: String, userId: UUID): Link {
        val link = linkRepository.findByCodeAndUserId(code, userId)
            ?: run {
                if (linkRepository.findByCode(code) != null) throw ForbiddenException()
                throw NotFoundException("Link not found.")
            }
        return link
    }

    private fun requireOwnedAndNotBinned(code: String, userId: UUID): Link {
        val link = requireOwned(code, userId)
        if (link.deletedAt != null) throw UnprocessableEntityException("Link is in the bin. Restore it before editing.")
        return link
    }

    @Transactional
    fun purgeOne(link: Link) {
        linkTagRepository.deleteByLinkId(link.id)
        linkRepository.delete(link)
        outboxRepository.save(buildLifecycleOutbox(link.code, "purged", link.userId, OffsetDateTime.now()))
        redisService.evictLinkCache(link.code)
        redisService.deleteClicksCounter(link.code)
    }

    private fun applyPatchFields(link: Link, patch: Map<String, JsonNode>) {
        if (patch.containsKey("long_url")) {
            val url = patch["long_url"]?.takeUnless { it.isNull }?.asText()
                ?: throw ValidationException("long_url cannot be null")
            if (!url.startsWith("http://") && !url.startsWith("https://")) {
                throw ValidationException("long_url must be a valid HTTP or HTTPS URL")
            }
            link.longUrl = url
            link.longUrlHash = sha256(url)
        }

        if (patch.containsKey("expires_at")) {
            link.expiresAt = patch["expires_at"]?.takeUnless { it.isNull }?.asText()
                ?.let { OffsetDateTime.parse(it) }
        }

        if (patch.containsKey("max_clicks")) {
            val newMax = patch["max_clicks"]?.takeUnless { it.isNull }?.asInt()
            if (newMax != null) {
                val currentCount = redisService.getClickCount(link.code)
                    ?: throw ServiceUnavailableException("Redis unavailable — cannot validate max_clicks constraint. Retry later.")
                if (newMax < currentCount) throw ConflictException(
                    "max_clicks ($newMax) cannot be less than current click count ($currentCount). Disable the link instead.",
                    mapOf("current_click_count" to currentCount)
                )
            }
            link.maxClicks = newMax
        }

        if (patch.containsKey("password")) {
            link.passwordHash = patch["password"]?.takeUnless { it.isNull }?.asText()
                ?.let { passwordEncoder.encode(it) }
        }

        if (patch.containsKey("is_active")) {
            link.isActive = patch["is_active"]?.asBoolean()
                ?: throw ValidationException("is_active cannot be null")
        }

        if (patch.containsKey("tags")) {
            val newTags = patch["tags"]?.takeUnless { it.isNull }
                ?.let { objectMapper.convertValue(it, Array<String>::class.java).toList() }
                ?: emptyList()
            replaceTags(link.id, newTags)
        }

        link.updatedAt = OffsetDateTime.now()
    }

    private fun replaceTags(linkId: UUID, tags: List<String>) {
        linkTagRepository.deleteByLinkId(linkId)
        saveTags(linkId, tags)
    }

    private fun saveTags(linkId: UUID, tags: List<String>) {
        tags.distinct().forEach { tag ->
            linkTagRepository.save(LinkTag(linkId = linkId, tag = tag))
        }
    }

    private fun fetchTagMap(linkIds: List<UUID>): Map<UUID, List<String>> {
        if (linkIds.isEmpty()) return emptyMap()
        return linkTagRepository.findTagsByLinkIds(linkIds)
            .groupBy({ it.linkId }, { it.tag })
    }

    private fun buildLifecycleOutbox(
        code: String,
        eventType: String,
        userId: UUID,
        timestamp: OffsetDateTime,
        longUrl: String? = null
    ): Outbox {
        val fields = mutableMapOf(
            "event_id" to UUID.randomUUID().toString(),
            "event_type" to eventType,
            "code" to code,
            "user_id" to userId.toString(),
            "occurred_at" to timestamp.toString(),
            timestampFieldName(eventType) to timestamp.toString()
        )
        if (eventType == "created" && longUrl != null) {
            fields["long_url"] = longUrl
        }
        val payload = objectMapper.writeValueAsString(fields)
        return Outbox(
            aggregateType = "link",
            aggregateId = code,
            eventType = "link.lifecycle",
            payload = payload
        )
    }

    private fun buildUpdatedOutbox(code: String, changedFields: List<String>, timestamp: OffsetDateTime): Outbox {
        val payload = objectMapper.writeValueAsString(
            mapOf(
                "event_id" to UUID.randomUUID().toString(),
                "code" to code,
                "changed_fields" to changedFields,
                "updated_at" to timestamp.toString()
            )
        )
        return Outbox(
            aggregateType = "link",
            aggregateId = code,
            eventType = "link.updated",
            payload = payload
        )
    }

    private fun timestampFieldName(eventType: String) = when (eventType) {
        "created" -> "created_at"
        "binned" -> "deleted_at"
        "restored" -> "restored_at"
        "purged" -> "purged_at"
        else -> "timestamp"
    }

    private fun sha256(input: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
        return digest.digest(input.toByteArray()).joinToString("") { "%02x".format(it) }
    }
}
