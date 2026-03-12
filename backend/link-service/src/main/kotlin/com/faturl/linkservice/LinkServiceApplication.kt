/**
 * LinkServiceApplication
 * Responsibility : Spring Boot entry point — wires container and starts server
 * Pattern used   : Spring Boot application with scheduled tasks enabled
 * Dependencies   : Spring context, scheduling
 */

package com.faturl.linkservice

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication
import org.springframework.scheduling.annotation.EnableScheduling

@SpringBootApplication
@EnableScheduling
class LinkServiceApplication

fun main(args: Array<String>) {
    runApplication<LinkServiceApplication>(*args)
}
