/**
 * KafkaConfig
 * Responsibility : Kafka consumer error handler with DLQ and exponential backoff retry policy
 * Pattern used   : Spring Kafka DefaultErrorHandler — deserialization failures bypass retry
 * Dependencies   : spring-kafka
 */

package com.faturl.analyticsservice.config

import org.apache.kafka.clients.consumer.ConsumerConfig
import org.apache.kafka.common.serialization.StringDeserializer
import org.springframework.boot.autoconfigure.kafka.KafkaProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.kafka.config.ConcurrentKafkaListenerContainerFactory
import org.springframework.kafka.core.ConsumerFactory
import org.springframework.kafka.core.DefaultKafkaConsumerFactory
import org.springframework.kafka.core.KafkaTemplate
import org.springframework.kafka.listener.DeadLetterPublishingRecoverer
import org.springframework.kafka.listener.DefaultErrorHandler
import org.springframework.kafka.support.serializer.ErrorHandlingDeserializer
import org.springframework.kafka.support.serializer.JsonDeserializer
import org.springframework.util.backoff.ExponentialBackOff
import org.apache.kafka.common.TopicPartition

@Configuration
class KafkaConfig(private val kafkaProperties: KafkaProperties) {

    /**
     * Error handler with three retries (1s → 5s → 25s), then DLQ.
     * Deserialization errors are routed to DLQ immediately (no retry).
     */
    @Bean
    fun kafkaErrorHandler(kafkaTemplate: KafkaTemplate<String, String>): DefaultErrorHandler {
        val recoverer = DeadLetterPublishingRecoverer(kafkaTemplate) { record, _ ->
            TopicPartition("${record.topic()}.dlq", -1)
        }

        // Exponential backoff: initial 1s, multiplier 5x, max 3 attempts (1s, 5s, 25s)
        val backOff = ExponentialBackOff(1000L, 5.0).apply {
            maxAttempts = 3
        }

        return DefaultErrorHandler(recoverer, backOff).apply {
            // Deserialization errors (permanent, no retry) → DLQ immediately
            addNotRetryableExceptions(org.springframework.kafka.support.serializer.DeserializationException::class.java)
        }
    }

    @Bean
    fun consumerFactory(): ConsumerFactory<String, String> {
        val props = kafkaProperties.buildConsumerProperties(null).toMutableMap<String, Any>()
        props[ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG] = StringDeserializer::class.java
        props[ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG] = ErrorHandlingDeserializer::class.java
        props[ErrorHandlingDeserializer.VALUE_DESERIALIZER_CLASS] = StringDeserializer::class.java.name
        return DefaultKafkaConsumerFactory(props)
    }

    @Bean
    fun kafkaListenerContainerFactory(
        consumerFactory: ConsumerFactory<String, String>,
        kafkaErrorHandler: DefaultErrorHandler
    ): ConcurrentKafkaListenerContainerFactory<String, String> {
        return ConcurrentKafkaListenerContainerFactory<String, String>().apply {
            this.consumerFactory = consumerFactory
            setCommonErrorHandler(kafkaErrorHandler)
        }
    }
}
