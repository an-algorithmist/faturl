/**
 * AppConfig
 * Responsibility : Typed application configuration loaded from environment variables
 * Pattern used   : @ConfigurationProperties — single source of truth for config
 * Dependencies   : Spring Boot autoconfiguration
 */

package com.faturl.linkservice.config

import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder

@ConfigurationProperties(prefix = "app")
data class AppProperties(
    val baseUrl: String,
    val internalSecret: String,
    val snowflake: SnowflakeProperties
)

data class SnowflakeProperties(
    val machineId: Int = 0,
    val secretKey: String
)

@Configuration
@EnableConfigurationProperties(AppProperties::class)
class AppConfig {

    @Bean
    fun passwordEncoder(): BCryptPasswordEncoder = BCryptPasswordEncoder(12)
}
