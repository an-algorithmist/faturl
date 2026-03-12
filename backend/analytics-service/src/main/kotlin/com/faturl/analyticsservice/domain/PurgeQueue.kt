/**
 * PurgeQueue
 * Responsibility : Queue of codes whose click_events need async batch deletion
 * Pattern used   : Work queue — populated by lifecycle consumer, drained by PurgeQueueScheduler
 * Dependencies   : JPA, PostgreSQL
 */

package com.faturl.analyticsservice.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.OffsetDateTime

@Entity
@Table(name = "purge_queue")
class PurgeQueue(

    @Id
    @Column(name = "code", nullable = false, length = 8)
    val code: String,

    @Column(name = "queued_at", nullable = false, updatable = false)
    val queuedAt: OffsetDateTime = OffsetDateTime.now()
)
