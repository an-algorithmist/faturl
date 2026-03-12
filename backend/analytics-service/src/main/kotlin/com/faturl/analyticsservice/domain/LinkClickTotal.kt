/**
 * LinkClickTotal
 * Responsibility : Pre-aggregated click count per code — updated atomically by the Kafka consumer
 * Pattern used   : Denormalized counter for sub-millisecond batch queries
 * Dependencies   : JPA, PostgreSQL
 */

package com.faturl.analyticsservice.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.OffsetDateTime

@Entity
@Table(name = "link_click_totals")
class LinkClickTotal(

    @Id
    @Column(name = "code", nullable = false, length = 8)
    val code: String,

    @Column(name = "total_clicks", nullable = false)
    var totalClicks: Long = 0,

    @Column(name = "updated_at", nullable = false)
    var updatedAt: OffsetDateTime = OffsetDateTime.now()
)
