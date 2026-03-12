// producer
// Responsibility : Kafka click event producer with ring buffer fallback and background drain goroutine
// Pattern used   : Async fire-and-forget; ring buffer absorbs Kafka unavailability
// Dependencies   : IBM/sarama, domain, RingBuffer, logger

package producer

import (
	"context"
	"encoding/json"
	"log/slog"
	"time"

	"github.com/IBM/sarama"
	"github.com/faturl/redirect-service/internal/domain"
)

const (
	topicLinkClicked = "link.clicked"
	drainRetryDelay  = 2 * time.Second
)

// KafkaProducer publishes click events to Kafka asynchronously.
// When Kafka is unavailable, events are buffered in the RingBuffer.
type KafkaProducer struct {
	producer sarama.SyncProducer
	buffer   *RingBuffer
	log      *slog.Logger
}

// NewKafkaProducer creates a KafkaProducer and starts the background drain goroutine.
func NewKafkaProducer(brokers []string, buffer *RingBuffer, log *slog.Logger) (*KafkaProducer, error) {
	cfg := sarama.NewConfig()
	cfg.Producer.Return.Successes = true
	cfg.Producer.RequiredAcks = sarama.WaitForAll
	cfg.Producer.Retry.Max = 3
	cfg.Producer.Idempotent = true
	cfg.Net.MaxOpenRequests = 1

	p, err := sarama.NewSyncProducer(brokers, cfg)
	if err != nil {
		return nil, err
	}

	kp := &KafkaProducer{producer: p, buffer: buffer, log: log}
	return kp, nil
}

// Emit serialises and publishes a click event.
// On Kafka failure, the event is pushed to the ring buffer for later retry.
func (kp *KafkaProducer) Emit(event *domain.ClickEvent) {
	payload, err := json.Marshal(event)
	if err != nil {
		kp.log.Error("kafka.event.marshal.failed", "error", err.Error())
		return
	}

	msg := &sarama.ProducerMessage{
		Topic: topicLinkClicked,
		Key:   sarama.StringEncoder(event.Code),
		Value: sarama.ByteEncoder(payload),
	}

	if _, _, err := kp.producer.SendMessage(msg); err != nil {
		kp.log.Warn("kafka.publish.failed event pushed to ring buffer",
			"code", event.Code, "error", err.Error())
		kp.buffer.Push(event)
	}
}

// StartDrainLoop runs in a goroutine, draining the ring buffer back to Kafka on recovery.
// It exits when ctx is cancelled (graceful shutdown).
func (kp *KafkaProducer) StartDrainLoop(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			kp.log.Info("kafka.drain.loop.stopped")
			return
		case event := <-kp.buffer.Drain():
			payload, err := json.Marshal(event)
			if err != nil {
				kp.log.Error("kafka.drain.marshal.failed", "error", err.Error())
				continue
			}
			msg := &sarama.ProducerMessage{
				Topic: topicLinkClicked,
				Key:   sarama.StringEncoder(event.Code),
				Value: sarama.ByteEncoder(payload),
			}
			if _, _, err := kp.producer.SendMessage(msg); err != nil {
				// Kafka still down — push back and wait before retrying.
				kp.buffer.Push(event)
				kp.log.Warn("kafka.drain.publish.failed retrying after delay", "error", err.Error())
				select {
				case <-ctx.Done():
					return
				case <-time.After(drainRetryDelay):
				}
			}
		}
	}
}

// Close flushes and shuts down the underlying Sarama producer.
func (kp *KafkaProducer) Close() error {
	return kp.producer.Close()
}
