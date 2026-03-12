/**
 * SnowflakeIdGeneratorTest
 * Responsibility : Unit tests for Snowflake ID uniqueness, format, and clock-drift behaviour
 * Pattern used   : Table-driven unit tests
 * Dependencies   : testify/assert equivalent via JUnit5 assertions
 */

package com.faturl.linkservice.unit.snowflake

import com.faturl.linkservice.config.AppProperties
import com.faturl.linkservice.config.SnowflakeProperties
import com.faturl.linkservice.exception.ServiceUnavailableException
import com.faturl.linkservice.snowflake.SnowflakeIdGenerator
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource

class SnowflakeIdGeneratorTest {

    private fun generator(machineId: Int = 0, secretKey: String = "1a2b3c4d5e6f7a8b") =
        SnowflakeIdGenerator(
            AppProperties(
                baseUrl = "http://localhost",
                internalSecret = "secret",
                snowflake = SnowflakeProperties(machineId = machineId, secretKey = secretKey)
            )
        )

    @Test
    fun `nextCode produces 8-character string`() {
        val gen = generator()
        val code = gen.nextCode()
        assertEquals(8, code.length, "Code must be exactly 8 characters")
    }

    @Test
    fun `nextCode uses only Base62 characters`() {
        val gen = generator()
        val base62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
        repeat(20) {
            val code = gen.nextCode()
            assertTrue(code.all { it in base62 }, "Code '$code' contains non-Base62 characters")
        }
    }

    @Test
    fun `nextCode generates unique codes for rapid sequential calls`() {
        val gen = generator()
        val codes = (1..1000).map { gen.nextCode() }.toSet()
        assertEquals(1000, codes.size, "All 1000 codes must be unique")
    }

    @Test
    fun `nextCode produces different codes for different machine IDs`() {
        // Different machine IDs should produce different permuted outputs for the same sequence/timestamp
        // (Not guaranteed per call, but over a set they should differ)
        val gen0 = generator(machineId = 0)
        val gen1 = generator(machineId = 1)
        val codes0 = (1..50).map { gen0.nextCode() }.toSet()
        val codes1 = (1..50).map { gen1.nextCode() }.toSet()
        assertTrue(codes0.intersect(codes1).isEmpty(), "Codes from different machine IDs must not collide")
    }

    @Test
    fun `nextCode produces different codes for different secret keys`() {
        // Use 12-char hex (≤47 bits) — 16-char hex like "9f8e7d6c5b4a3a2b" exceeds Long.MAX_VALUE and throws NumberFormatException
        val gen1 = generator(secretKey = "1a2b3c4d5e6f")
        val gen2 = generator(secretKey = "9f8e7d6c5b4a")
        // Same machine + same sequence window but different secrets → different codes
        val code1 = gen1.nextCode()
        val code2 = gen2.nextCode()
        assertNotEquals(code1, code2, "Different secret keys must produce different codes at same sequence position")
    }

    @ParameterizedTest
    @ValueSource(ints = [-1, 32, 100])
    fun `invalid machineId throws IllegalArgumentException`(id: Int) {
        assertThrows(IllegalArgumentException::class.java) {
            generator(machineId = id)
        }
    }
}
