/**
 * ClickEventConsumer
 * Responsibility : Consumes link.clicked Kafka events — enriches with geo-IP + UA, persists
 * Pattern used   : Kafka @KafkaListener with Spring transactional boundary + DLQ on failure
 * Dependencies   : ClickEventRepository, LinkClickTotalRepository, GeoIPService, UserAgentParser
 */

package com.faturl.analyticsservice.kafka

import com.faturl.analyticsservice.domain.ClickEventEntity
import com.faturl.analyticsservice.geoip.GeoIPService
import com.faturl.analyticsservice.kafka.event.ClickedEvent
import com.faturl.analyticsservice.repository.ClickEventRepository
import com.faturl.analyticsservice.useragent.UserAgentParser
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.kafka.annotation.KafkaListener
import org.springframework.messaging.handler.annotation.Payload
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

@Component
class ClickEventConsumer(
    private val clickEventRepository: ClickEventRepository,
    private val geoIPService: GeoIPService,
    private val userAgentParser: UserAgentParser,
    private val objectMapper: ObjectMapper
) {

    private val log = LoggerFactory.getLogger(javaClass)

    @KafkaListener(
        topics = ["\${app.kafka.topic.clicked:link.clicked}"],
        groupId = "\${spring.kafka.consumer.group-id}",
        containerFactory = "kafkaListenerContainerFactory"
    )
    @Transactional
    fun consume(@Payload rawMessage: String) {
        val event = objectMapper.readValue(rawMessage, ClickedEvent::class.java)
        processClickEvent(event)
    }

    private fun processClickEvent(event: ClickedEvent) {
        val location = event.ipAddress?.let { geoIPService.lookup(it) }
        val parsedUA = event.userAgent?.let { userAgentParser.parse(it) }

        val entity = ClickEventEntity(
            eventId = event.eventId,
            code = event.code,
            clickedAt = event.clickedAt,
            visitorHash = event.visitorHash,
            ipAddress = event.ipAddress,
            userAgent = event.userAgent,
            referrer = event.referrer,
            country = location?.country,
            city = location?.city,
            deviceType = parsedUA?.deviceType,
            browser = parsedUA?.browser,
            os = parsedUA?.os,
            utmSource = event.utmSource,
            utmMedium = event.utmMedium,
            utmCampaign = event.utmCampaign,
            utmTerm = event.utmTerm,
            utmContent = event.utmContent,
            requestId = event.requestId
        )

        // ON CONFLICT (event_id, clicked_at) DO NOTHING — idempotent for Kafka at-least-once.
        // Only increment link_click_totals if this was a genuinely new event (rows affected = 1).
        val inserted = clickEventRepository.insertIfAbsent(entity)
        if (inserted == 1) {
            clickEventRepository.upsertClickTotal(event.code)
            log.info("click.event.processed code={} eventId={}", event.code, event.eventId)
        } else {
            log.info("click.event.duplicate code={} eventId={}", event.code, event.eventId)
        }
    }
}
