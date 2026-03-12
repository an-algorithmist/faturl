/**
 * RedisService
 * Responsibility : All Redis operations for link-service — cache warming, counter reads, rate limiting
 * Pattern used   : Service encapsulating Redis; all calls are best-effort (failure logged, not thrown)
 * Dependencies   : RedisTemplate, AppProperties
 */

package com.faturl.linkservice.redis

import com.faturl.linkservice.domain.Link
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.data.redis.core.RedisTemplate
import org.springframework.stereotype.Service
import java.time.Duration
import java.time.format.DateTimeFormatter

private const val CACHE_TTL_SECONDS = 14400L
private const val RATE_LIMIT_TTL_SECONDS = 60L
private val ISO_FMT: DateTimeFormatter = DateTimeFormatter.ISO_OFFSET_DATE_TIME

@Service
class RedisService(
    @Qualifier("redisTemplate") private val redis: RedisTemplate<String, String>
) {

    private val log = LoggerFactory.getLogger(RedisService::class.java)

    /**
     * Warm the link cache after create or update. Failures are silent — redirect-service warms on miss.
     */
    fun warmLinkCache(link: Link, passwordHash: String?) {
        runCatching {
            val key = "link:${link.code}"
            val fields = mutableMapOf(
                "long_url" to link.longUrl,
                "is_active" to link.isActive.toString(),
                "created_at" to ISO_FMT.format(link.createdAt)
            )
            link.expiresAt?.let { fields["expires_at"] = ISO_FMT.format(it) }
            link.maxClicks?.let { fields["max_clicks"] = it.toString() }
            passwordHash?.let { fields["password_hash"] = it }

            redis.opsForHash<String, String>().putAll(key, fields)
            redis.expire(key, Duration.ofSeconds(CACHE_TTL_SECONDS))
        }.onFailure { ex ->
            log.warn("redis.cache.warm.failed code={} error={}", link.code, ex.message)
        }
    }

    /**
     * Evict the link cache entry. Used on soft-delete and permanent purge.
     */
    fun evictLinkCache(code: String) {
        runCatching { redis.delete("link:$code") }
            .onFailure { log.warn("redis.cache.evict.failed code=$code") }
    }

    /**
     * Delete the clicks counter key. Used only on permanent purge.
     */
    fun deleteClicksCounter(code: String) {
        runCatching { redis.delete("clicks:$code") }
            .onFailure { log.warn("redis.clicks.delete.failed code=$code") }
    }

    /**
     * Seed the clicks counter to 0 on link creation. NX flag: only if absent.
     */
    fun initClicksCounter(code: String) {
        runCatching { redis.opsForValue().setIfAbsent("clicks:$code", "0") }
            .onFailure { log.warn("redis.clicks.init.failed code=$code") }
    }

    /**
     * Read the current click count for max_clicks guard validation in PATCH.
     * @return current count, or null if Redis is unavailable
     */
    fun getClickCount(code: String): Long? {
        return runCatching {
            redis.opsForValue().get("clicks:$code")?.toLongOrNull() ?: 0L
        }.getOrElse { ex ->
            log.warn("redis.clicks.read.failed code=$code error=${ex.message}")
            null
        }
    }

    /**
     * Check and increment the per-user creation rate limit counter.
     * @return true if the request is within the limit, false if it should be rejected
     */
    fun checkAndIncrementCreateRateLimit(userId: String): Boolean {
        return runCatching {
            val key = "ratelimit:create:$userId"
            val count = redis.opsForValue().increment(key) ?: 1L
            if (count == 1L) redis.expire(key, Duration.ofSeconds(RATE_LIMIT_TTL_SECONDS))
            count <= 20
        }.getOrElse { ex ->
            log.warn("redis.ratelimit.failed userId=$userId error=${ex.message}")
            true // Best-effort: allow through on Redis failure
        }
    }
}
