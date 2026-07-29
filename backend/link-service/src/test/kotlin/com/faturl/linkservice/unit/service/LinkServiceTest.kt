/**
 * LinkServiceTest
 * Responsibility : Unit tests for LinkServiceImpl — mocked repository layer
 * Pattern used   : MockK-based unit tests with table-driven cases for each operation
 * Dependencies   : MockK, JUnit5
 */

package com.faturl.linkservice.unit.service

import com.fasterxml.jackson.databind.ObjectMapper
import com.faturl.linkservice.api.dto.CreateLinkRequest
import com.faturl.linkservice.config.AppProperties
import com.faturl.linkservice.config.SnowflakeProperties
import com.faturl.linkservice.domain.Link
import com.faturl.linkservice.domain.Outbox
import com.faturl.linkservice.exception.*
import com.faturl.linkservice.redis.RedisService
import com.faturl.linkservice.repository.LinkRepository
import com.faturl.linkservice.repository.LinkTagRepository
import com.faturl.linkservice.repository.OutboxRepository
import com.faturl.linkservice.service.LinkMapper
import com.faturl.linkservice.service.LinkServiceImpl
import com.faturl.linkservice.snowflake.SnowflakeIdGenerator
import io.mockk.*
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Nested
import org.junit.jupiter.api.Test
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder
import java.time.OffsetDateTime
import java.util.UUID

class LinkServiceTest {

    private val linkRepository = mockk<LinkRepository>()
    private val linkTagRepository = mockk<LinkTagRepository>()
    private val outboxRepository = mockk<OutboxRepository>()
    private val snowflake = mockk<SnowflakeIdGenerator>()
    private val redisService = mockk<RedisService>(relaxed = true)
    private val passwordEncoder = BCryptPasswordEncoder(4) // low cost for tests
    private val objectMapper = ObjectMapper().apply { findAndRegisterModules() }
    private val appProperties = AppProperties(
        baseUrl = "http://localhost",
        internalSecret = "secret",
        snowflake = SnowflakeProperties(machineId = 0, secretKey = "1a2b3c4d5e6f7a8b")
    )
    private val mapper = LinkMapper(appProperties)

    private lateinit var service: LinkServiceImpl

    @BeforeEach
    fun setUp() {
        service = LinkServiceImpl(
            linkRepository, linkTagRepository, outboxRepository,
            snowflake, redisService, passwordEncoder, mapper, objectMapper
        )
        every { outboxRepository.save(any()) } returnsArgument 0
        every { linkTagRepository.save(any()) } returnsArgument 0
        every { linkTagRepository.findTagNamesByLinkId(any()) } returns emptyList()
        every { redisService.checkAndIncrementCreateRateLimit(any()) } returns true
    }

    private fun linkFixture(userId: UUID = UUID.randomUUID(), code: String = "testCode") = Link(
        code = code,
        longUrl = "https://example.com/test",
        longUrlHash = "abc123",
        userId = userId
    )

    @Nested
    inner class CreateLink {

        @Test
        fun `returns existing link on dedup hit`() {
            val userId = UUID.randomUUID()
            val existing = linkFixture(userId)
            every { linkRepository.findByUserIdAndLongUrlHashAndDeletedAtIsNull(userId, any()) } returns existing
            every { linkTagRepository.findTagNamesByLinkId(existing.id) } returns listOf("tag1")

            val request = CreateLinkRequest(longUrl = "https://example.com/test")
            val (response, isNew) = service.createLink(request, userId)

            assertFalse(isNew)
            assertEquals(existing.code, response.code)
        }

        @Test
        fun `creates new link when no dedup match`() {
            val userId = UUID.randomUUID()
            val code = "newCode1"
            every { linkRepository.findByUserIdAndLongUrlHashAndDeletedAtIsNull(userId, any()) } returns null
            every { snowflake.nextCode() } returns code
            every { linkRepository.save(any()) } returnsArgument 0
            every { linkRepository.saveAndFlush(any()) } returnsArgument 0

            val request = CreateLinkRequest(longUrl = "https://new-example.com/path", tags = listOf("promo"))
            val (response, isNew) = service.createLink(request, userId)

            assertTrue(isNew)
            assertEquals(code, response.code)
            assertEquals("https://new-example.com/path", response.longUrl)
            val outbox = slot<Outbox>()
            verify(exactly = 1) { outboxRepository.save(capture(outbox)) }
            assertLifecyclePayload(outbox.captured, "created", "created_at")
        }

        @Test
        fun `throws TooManyRequestsException when rate limit exceeded`() {
            every { redisService.checkAndIncrementCreateRateLimit(any()) } returns false
            assertThrows(TooManyRequestsException::class.java) {
                service.createLink(CreateLinkRequest(longUrl = "https://x.com"), UUID.randomUUID())
            }
        }
    }

    @Nested
    inner class GetLink {

        @Test
        fun `returns link when user owns it`() {
            val userId = UUID.randomUUID()
            val link = linkFixture(userId)
            every { linkRepository.findByCodeAndUserId(link.code, userId) } returns link

            val result = service.getLink(link.code, userId)
            assertEquals(link.code, result.code)
        }

        @Test
        fun `throws NotFoundException when code does not exist`() {
            val userId = UUID.randomUUID()
            every { linkRepository.findByCodeAndUserId("nope", userId) } returns null
            every { linkRepository.findByCode("nope") } returns null

            assertThrows(NotFoundException::class.java) {
                service.getLink("nope", userId)
            }
        }

        @Test
        fun `throws ForbiddenException when code exists but owned by another user`() {
            val userId = UUID.randomUUID()
            val otherLink = linkFixture(UUID.randomUUID(), "otherCode")
            every { linkRepository.findByCodeAndUserId("otherCode", userId) } returns null
            every { linkRepository.findByCode("otherCode") } returns otherLink

            assertThrows(ForbiddenException::class.java) {
                service.getLink("otherCode", userId)
            }
        }
    }

    @Nested
    inner class DeleteLink {

        @Test
        fun `soft-deletes an active link`() {
            val userId = UUID.randomUUID()
            val link = linkFixture(userId)
            every { linkRepository.findByCodeAndUserId(link.code, userId) } returns link
            every { linkRepository.save(any()) } returnsArgument 0

            service.deleteLink(link.code, userId)

            assertNotNull(link.deletedAt)
            assertFalse(link.isActive)
            val outbox = slot<Outbox>()
            verify(exactly = 1) { outboxRepository.save(capture(outbox)) }
            assertLifecyclePayload(outbox.captured, "binned", "deleted_at")
        }

        @Test
        fun `is idempotent when link already binned`() {
            val userId = UUID.randomUUID()
            val link = linkFixture(userId).apply { deletedAt = OffsetDateTime.now() }
            every { linkRepository.findByCodeAndUserId(link.code, userId) } returns link

            service.deleteLink(link.code, userId) // must not throw

            verify(exactly = 0) { outboxRepository.save(any()) }
        }
    }

    @Nested
    inner class RestoreLink {

        @Test
        fun `restores a binned link`() {
            val userId = UUID.randomUUID()
            val link = linkFixture(userId).apply { deletedAt = OffsetDateTime.now().minusDays(1) }
            every { linkRepository.findByCodeAndUserId(link.code, userId) } returns link
            every { linkRepository.save(any()) } returnsArgument 0

            val result = service.restoreLink(link.code, userId)

            assertNull(result.deletedAt)
            assertTrue(result.isActive)
            val outbox = slot<Outbox>()
            verify(exactly = 1) { outboxRepository.save(capture(outbox)) }
            assertLifecyclePayload(outbox.captured, "restored", "restored_at")
        }

        @Test
        fun `throws UnprocessableEntityException when link is not binned`() {
            val userId = UUID.randomUUID()
            val link = linkFixture(userId) // not in bin
            every { linkRepository.findByCodeAndUserId(link.code, userId) } returns link

            assertThrows(UnprocessableEntityException::class.java) {
                service.restoreLink(link.code, userId)
            }
        }
    }

    @Nested
    inner class PermanentDeleteLink {

        @Test
        fun `purges a binned link with canonical event timestamp`() {
            val userId = UUID.randomUUID()
            val link = linkFixture(userId).apply { deletedAt = OffsetDateTime.now().minusDays(1) }
            every { linkRepository.findByCodeAndUserId(link.code, userId) } returns link
            every { linkTagRepository.deleteByLinkId(link.id) } just Runs
            every { linkRepository.delete(link) } just Runs

            service.permanentDeleteLink(link.code, userId)

            val outbox = slot<Outbox>()
            verify(exactly = 1) { outboxRepository.save(capture(outbox)) }
            assertLifecyclePayload(outbox.captured, "purged", "purged_at")
        }
    }

    private fun assertLifecyclePayload(outbox: Outbox, eventType: String, timestampField: String) {
        assertEquals("link.lifecycle", outbox.eventType)
        val payload = objectMapper.readTree(outbox.payload)
        assertEquals(eventType, payload["event_type"].asText())
        assertEquals(payload[timestampField].asText(), payload["occurred_at"].asText())
        assertDoesNotThrow { OffsetDateTime.parse(payload["occurred_at"].asText()) }
        assertDoesNotThrow { UUID.fromString(payload["event_id"].asText()) }
    }
}
