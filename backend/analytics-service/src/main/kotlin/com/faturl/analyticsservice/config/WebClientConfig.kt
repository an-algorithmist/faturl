/**
 * WebClientConfig
 * Responsibility : Configure WebClient for synchronous calls to link-service
 * Pattern used   : Spring WebClient with base URL from config
 * Dependencies   : spring-boot-starter-webflux (WebClient)
 */

package com.faturl.analyticsservice.config

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.web.reactive.function.client.WebClient

@Configuration
class WebClientConfig {

    @Bean
    fun linkServiceWebClient(appProperties: AppProperties): WebClient =
        WebClient.builder()
            .baseUrl(appProperties.linkServiceBaseUrl)
            .build()
}
