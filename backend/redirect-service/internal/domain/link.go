// domain
// Responsibility : Domain types for link data consumed by redirect-service (read-only)
// Pattern used   : Plain value types — no ORM annotations, no HTTP bindings
// Dependencies   : time

package domain

import "time"

// Link represents the data the redirect-service needs to serve a redirect.
// It is populated from the Redis cache on hit, or from PostgreSQL on cache miss.
type Link struct {
	Code         string
	LongURL      string
	IsActive     bool
	ExpiresAt    *time.Time
	MaxClicks    *int64
	PasswordHash *string
	CreatedAt    time.Time
}

// IsExpiredByDate reports whether the link has passed its expiration timestamp.
func (l *Link) IsExpiredByDate() bool {
	return l.ExpiresAt != nil && time.Now().UTC().After(*l.ExpiresAt)
}

// IsPasswordProtected reports whether the link requires a password to access.
func (l *Link) IsPasswordProtected() bool {
	return l.PasswordHash != nil && *l.PasswordHash != ""
}

// ClickEvent is the payload emitted to the link.clicked Kafka topic.
type ClickEvent struct {
	EventID     string  `json:"event_id"`
	RequestID   string  `json:"request_id"`
	Code        string  `json:"code"`
	ClickedAt   string  `json:"clicked_at"`
	VisitorHash string  `json:"visitor_hash"`
	IPAddress   string  `json:"ip_address"`
	UserAgent   string  `json:"user_agent"`
	Referrer    string  `json:"referrer"`
	UTMSource   *string `json:"utm_source"`
	UTMMedium   *string `json:"utm_medium"`
	UTMCampaign *string `json:"utm_campaign"`
	UTMTerm     *string `json:"utm_term"`
	UTMContent  *string `json:"utm_content"`
}
