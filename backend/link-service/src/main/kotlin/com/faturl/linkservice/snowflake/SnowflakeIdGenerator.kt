/**
 * SnowflakeIdGenerator
 * Responsibility : Generate globally unique 8-character Base62 short codes in-process
 * Pattern used   : Snowflake ID — 32-bit timestamp | 5-bit machine | 10-bit sequence, then XOR + bit permutation
 * Dependencies   : AppProperties (machineId, secretKey)
 */

package com.faturl.linkservice.snowflake

import com.faturl.linkservice.config.AppProperties
import com.faturl.linkservice.exception.ServiceUnavailableException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.time.Instant

@Component
class SnowflakeIdGenerator(private val appProperties: AppProperties) {

    private val log = LoggerFactory.getLogger(SnowflakeIdGenerator::class.java)

    private val customEpoch = Instant.parse("2026-01-01T00:00:00Z").epochSecond

    private val machineId: Long = appProperties.snowflake.machineId.toLong()
        .also { require(it in 0..31) { "SNOWFLAKE_MACHINE_ID must be 0..31" } }

    private val secretKey: Long = appProperties.snowflake.secretKey
        .toLong(16)
        .and(0x7FFFFFFFFFFFL) // mask to 47 bits

    private var lastTimestamp: Long = -1L
    private var sequence: Long = 0L

    // Deterministic bit permutation for 47 bits generated once with a fixed seed.
    private val bitPermutation: IntArray = buildPermutation()

    /**
     * @return 8-character Base62 encoded short code
     * @throws ServiceUnavailableException if clock drifts >= 5 seconds backwards
     */
    @Synchronized
    fun nextCode(): String {
        val rawId = nextRawId()
        val shuffled = permuteBits(rawId xor secretKey)
        return base62Encode(shuffled)
    }

    private fun nextRawId(): Long {
        var currentTimestamp = currentSeconds()

        when {
            currentTimestamp < lastTimestamp -> {
                val drift = lastTimestamp - currentTimestamp
                if (drift < 5) {
                    log.warn("snowflake.clock.drift driftSeconds={}", drift)
                    spinUntilCaughtUp()
                    currentTimestamp = currentSeconds()
                } else {
                    log.error("snowflake.clock.drift.critical driftSeconds={}", drift)
                    throw ServiceUnavailableException("Clock drift of ${drift}s detected. ID generation refused.")
                }
            }
            currentTimestamp == lastTimestamp -> {
                sequence = (sequence + 1) and 0x3FFL
                if (sequence == 0L) {
                    // Sequence overflow — wait for next second
                    currentTimestamp = spinUntilNextSecond(currentTimestamp)
                }
            }
            else -> sequence = 0L
        }

        lastTimestamp = currentTimestamp
        val elapsed = currentTimestamp - customEpoch
        return (elapsed shl 15) or (machineId shl 10) or sequence
    }

    private fun spinUntilCaughtUp() {
        var now = currentSeconds()
        while (now < lastTimestamp) {
            Thread.sleep(1)
            now = currentSeconds()
        }
    }

    private fun spinUntilNextSecond(current: Long): Long {
        var ts = current
        while (ts <= lastTimestamp) {
            Thread.sleep(1)
            ts = currentSeconds()
        }
        return ts
    }

    private fun currentSeconds(): Long = Instant.now().epochSecond

    private fun permuteBits(id: Long): Long {
        var result = 0L
        for (i in 0 until 47) {
            val sourceBit = (id shr bitPermutation[i]) and 1L
            result = result or (sourceBit shl i)
        }
        return result
    }

    private fun base62Encode(value: Long): String {
        val chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
        val sb = StringBuilder(8)
        var remaining = value
        repeat(8) {
            sb.append(chars[(remaining % 62).toInt()])
            remaining /= 62
        }
        return sb.reverse().toString()
    }

    companion object {
        private fun buildPermutation(): IntArray {
            val arr = IntArray(47) { it }
            val rng = java.util.Random(0xDEADBEEFL)
            for (i in 46 downTo 1) {
                val j = rng.nextInt(i + 1)
                val tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp
            }
            return arr
        }
    }
}
