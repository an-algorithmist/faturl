/**
 * AnalyticsServiceApplication
 * Responsibility : Spring Boot entry point — wires container and starts server
 * Pattern used   : Spring Boot application with scheduling enabled
 * Dependencies   : Spring context, scheduling
 */

package com.faturl.analyticsservice

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication
import org.springframework.scheduling.annotation.EnableScheduling

@SpringBootApplication
@EnableScheduling
class AnalyticsServiceApplication

fun main(args: Array<String>) {
    runApplication<AnalyticsServiceApplication>(*args)
}
