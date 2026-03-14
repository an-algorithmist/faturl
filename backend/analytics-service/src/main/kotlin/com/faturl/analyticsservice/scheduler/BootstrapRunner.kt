/**
 * BootstrapRunner
 * Responsibility : On startup, bootstrap link_owners from link-service if table is empty
 * Pattern used   : ApplicationRunner — runs once after Spring context is ready
 * Dependencies   : OwnershipValidator
 */

package com.faturl.analyticsservice.scheduler

import com.faturl.analyticsservice.service.OwnershipValidator
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

@Component
class BootstrapRunner(private val ownershipValidator: OwnershipValidator) : ApplicationRunner {

    private val log = LoggerFactory.getLogger(javaClass)

    override fun run(args: ApplicationArguments) {
        runCatching {
            ownershipValidator.bootstrapIfEmpty()
        }.onFailure { ex ->
            log.warn("bootstrap.failed error={}", ex.message)
        }
    }

    @Scheduled(fixedDelayString = "\${app.scheduler.owners-reconcile-delay-ms:300000}")
    fun reconcileOwners() {
        runCatching {
            ownershipValidator.reconcileOwnersSnapshot()
        }.onFailure { ex ->
            log.warn("owners.reconcile.failed error={}", ex.message)
        }
    }
}
