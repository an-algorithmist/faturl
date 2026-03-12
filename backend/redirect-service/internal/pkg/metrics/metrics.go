// metrics
// Responsibility : Prometheus metric registrations for redirect-service
// Pattern used   : Singleton metric variables registered once at startup
// Dependencies   : prometheus/client_golang

package metrics

import (
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"
)

var (
	// LostClicks counts click events dropped from the ring buffer on overflow.
	LostClicks = promauto.NewCounter(prometheus.CounterOpts{
		Namespace: "redirect",
		Name:      "lost_clicks_total",
		Help:      "Total click events dropped due to Kafka ring buffer overflow.",
	})

	// RedirectsTotal counts all redirect attempts by outcome.
	RedirectsTotal = promauto.NewCounterVec(prometheus.CounterOpts{
		Namespace: "redirect",
		Name:      "requests_total",
		Help:      "Total redirect requests by outcome.",
	}, []string{"outcome"}) // outcomes: redirect, password_gate, not_found, expired, rate_limited

	// CacheHits / CacheMisses for Redis link cache.
	CacheHits = promauto.NewCounter(prometheus.CounterOpts{
		Namespace: "redirect",
		Name:      "cache_hits_total",
		Help:      "Total Redis cache hits for link lookups.",
	})
	CacheMisses = promauto.NewCounter(prometheus.CounterOpts{
		Namespace: "redirect",
		Name:      "cache_misses_total",
		Help:      "Total Redis cache misses (fell through to PostgreSQL).",
	})

	// RequestDuration tracks latency per endpoint.
	RequestDuration = promauto.NewHistogramVec(prometheus.HistogramOpts{
		Namespace: "redirect",
		Name:      "request_duration_seconds",
		Help:      "HTTP request latency by handler.",
		Buckets:   prometheus.DefBuckets,
	}, []string{"handler"})
)
