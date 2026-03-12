// producer
// Responsibility : Bounded in-memory ring buffer for Kafka fallback — absorbs 5-min click volume
// Pattern used   : Buffered channel as ring buffer; drop oldest on overflow
// Dependencies   : domain, metrics

package producer

import (
	"github.com/faturl/redirect-service/internal/domain"
	"github.com/faturl/redirect-service/internal/pkg/metrics"
)

// RingBuffer is a bounded channel that buffers click events when Kafka is unavailable.
// On overflow it drops the oldest event and increments the lost_clicks counter.
type RingBuffer struct {
	ch chan *domain.ClickEvent
}

// NewRingBuffer creates a RingBuffer with the given capacity.
// Capacity should be sized for 5 minutes of peak traffic:
// at 100 req/s peak → 30,000 events.
func NewRingBuffer(capacity int) *RingBuffer {
	return &RingBuffer{ch: make(chan *domain.ClickEvent, capacity)}
}

// Push adds an event to the buffer.
// If the buffer is full it evicts the oldest event (incrementing lost_clicks) and inserts the new one.
func (rb *RingBuffer) Push(event *domain.ClickEvent) {
	select {
	case rb.ch <- event:
	default:
		// Buffer full — drop oldest to make room, then push new event.
		select {
		case <-rb.ch:
			metrics.LostClicks.Inc()
		default:
		}
		// Non-blocking push; if still full (concurrent drain emptied then refilled), count as lost.
		select {
		case rb.ch <- event:
		default:
			metrics.LostClicks.Inc()
		}
	}
}

// Drain returns the underlying channel so the Kafka publisher can read from it.
func (rb *RingBuffer) Drain() <-chan *domain.ClickEvent {
	return rb.ch
}

// Len returns the current number of buffered events.
func (rb *RingBuffer) Len() int {
	return len(rb.ch)
}
