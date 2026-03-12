/**
 * GeoIPService
 * Responsibility : Resolve IP address to country + city using MaxMind GeoLite2
 * Pattern used   : Fail-open — returns null fields on any lookup failure, never throws
 * Dependencies   : com.maxmind.geoip2:geoip2, AppProperties
 */

package com.faturl.analyticsservice.geoip

import com.faturl.analyticsservice.config.AppProperties
import com.maxmind.db.CHMCache
import com.maxmind.geoip2.DatabaseReader
import jakarta.annotation.PostConstruct
import org.slf4j.LoggerFactory
import org.springframework.core.io.ResourceLoader
import org.springframework.stereotype.Service
import java.io.File
import java.net.InetAddress

data class GeoLocation(
    val country: String?,
    val city: String?
)

@Service
class GeoIPService(
    private val appProperties: AppProperties,
    private val resourceLoader: ResourceLoader
) {

    private val log = LoggerFactory.getLogger(javaClass)
    private var reader: DatabaseReader? = null

    @PostConstruct
    fun init() {
        runCatching {
            val resource = resourceLoader.getResource(appProperties.geoipDatabasePath)
            if (!resource.exists()) {
                log.warn("geoip.database.not_found path={}", appProperties.geoipDatabasePath)
                return
            }
            // Prefer File-based builder when accessible on the filesystem — allows CHMCache
            // to memory-map the database for reuse across lookups (MaxMind recommendation).
            // Classpath resources fall back to InputStream (e.g. during tests).
            val builder = runCatching { DatabaseReader.Builder(resource.file).withCache(CHMCache()) }
                .getOrElse { DatabaseReader.Builder(resource.inputStream) }
            reader = builder.build()
            log.info("geoip.database.loaded path={}", appProperties.geoipDatabasePath)
        }.onFailure { ex ->
            log.warn("geoip.database.load_failed error={}", ex.message)
        }
    }

    fun lookup(ipAddress: String): GeoLocation {
        val dbReader = reader ?: return GeoLocation(null, null)
        return runCatching {
            val inet = InetAddress.getByName(ipAddress)
            val response = dbReader.city(inet)
            GeoLocation(
                country = response.country.isoCode,
                city = response.city.name
            )
        }.getOrElse { ex ->
            log.debug("geoip.lookup.failed ip={} error={}", ipAddress, ex.message)
            GeoLocation(null, null)
        }
    }
}
