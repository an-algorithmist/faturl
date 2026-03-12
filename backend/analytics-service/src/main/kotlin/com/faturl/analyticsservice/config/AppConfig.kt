/**
 * AppConfig
 * Responsibility : Typed application configuration loaded from environment variables
 * Pattern used   : @ConfigurationProperties — single source of truth for all config
 * Dependencies   : Spring Boot autoconfiguration
 */

package com.faturl.analyticsservice.config

import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Configuration

@ConfigurationProperties(prefix = "app")
data class AppProperties(
    val internalSecret: String,
    val linkServiceBaseUrl: String,
    val geoipDatabasePath: String = "classpath:GeoLite2-City.mmdb",
    val queryTimeoutSeconds: Int = 5
)

@Configuration
@EnableConfigurationProperties(AppProperties::class)
class AppConfig
