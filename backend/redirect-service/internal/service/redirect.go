// service
// Responsibility : All business logic for redirect, preview, and unlock operations
// Pattern used   : Service layer with singleflight cache stampede prevention
// Dependencies   : repository, redis, KafkaProducer, bcrypt, singleflight

package service

import (
	"context"
	"fmt"
	"log/slog"
	"net/url"
	"time"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
	"golang.org/x/crypto/bcrypt"
	"golang.org/x/sync/singleflight"

	"github.com/faturl/redirect-service/internal/domain"
	apperrors "github.com/faturl/redirect-service/internal/pkg/errors"
	"github.com/faturl/redirect-service/internal/pkg/metrics"
	"github.com/faturl/redirect-service/internal/pkg/visitor"
	"github.com/faturl/redirect-service/internal/repository"
)

const (
	cacheTTL             = 4 * time.Hour
	unlockFailureLimit   = 30
	unlockFailureTTL     = 60 * time.Second
)

// ClickEventEmitter is implemented by the Kafka producer.
type ClickEventEmitter interface {
	Emit(event *domain.ClickEvent)
}

// RedirectSvc is the contract the handler layer depends on.
type RedirectSvc interface {
	Redirect(ctx context.Context, code string, cc ClickContext) (*RedirectResult, error)
	Preview(ctx context.Context, code string) (*PreviewResult, error)
	Unlock(ctx context.Context, code, password string, cc ClickContext) (*UnlockResult, error)
}

// RedirectService handles all redirect business logic.
type RedirectService struct {
	linkRepo  repository.LinkRepository
	redis     *redis.Client
	emitter   ClickEventEmitter
	sfGroup   singleflight.Group
	log       *slog.Logger
}

// New creates a RedirectService with all required dependencies injected.
func New(
	linkRepo repository.LinkRepository,
	redis *redis.Client,
	emitter ClickEventEmitter,
	log *slog.Logger,
) *RedirectService {
	return &RedirectService{
		linkRepo: linkRepo,
		redis:    redis,
		emitter:  emitter,
		log:      log,
	}
}

// RedirectResult is returned by Redirect on success.
type RedirectResult struct {
	Location            string
	IsPasswordProtected bool
}

// PreviewResult is returned by Preview on success.
type PreviewResult struct {
	Code                string
	DestinationURL      *string
	IsPasswordProtected bool
	CreatedAt           time.Time
}

// UnlockResult is returned by Unlock on success.
type UnlockResult struct {
	RedirectURL string
}

// ClickContext carries per-request data needed to build a ClickEvent.
type ClickContext struct {
	RequestID string
	IP        string
	UserAgent string
	Referrer  string
}

// Redirect resolves a short code. It enforces active/expiry/password constraints,
// increments the click counter, and fires an async click event.
func (s *RedirectService) Redirect(ctx context.Context, code string, cc ClickContext) (*RedirectResult, error) {
	link, err := s.lookupLink(ctx, code)
	if err != nil {
		return nil, err
	}

	if err := s.enforceConstraints(link); err != nil {
		return nil, err
	}

	if link.IsPasswordProtected() {
		metrics.RedirectsTotal.WithLabelValues("password_gate").Inc()
		return &RedirectResult{Location: "/app/unlock/" + code, IsPasswordProtected: true}, nil
	}

	if err := s.incrementAndCheckClicks(ctx, code, link.MaxClicks); err != nil {
		return nil, err
	}

	metrics.RedirectsTotal.WithLabelValues("redirect").Inc()
	go s.emitClickEvent(ctx, code, link.LongURL, cc)

	return &RedirectResult{Location: link.LongURL}, nil
}

// Preview returns link metadata without redirecting or counting a click.
func (s *RedirectService) Preview(ctx context.Context, code string) (*PreviewResult, error) {
	link, err := s.lookupLink(ctx, code)
	if err != nil {
		return nil, err
	}

	if err := s.enforceConstraints(link); err != nil {
		return nil, err
	}

	result := &PreviewResult{
		Code:                link.Code,
		IsPasswordProtected: link.IsPasswordProtected(),
		CreatedAt:           link.CreatedAt,
	}
	if !link.IsPasswordProtected() {
		result.DestinationURL = &link.LongURL
	}
	return result, nil
}

// Unlock verifies a password for a password-protected link, increments the click
// counter on success, and fires an async click event.
func (s *RedirectService) Unlock(ctx context.Context, code, password string, cc ClickContext) (*UnlockResult, error) {
	// Per-code brute-force guard: max 30 attempts per 60 seconds.
	failKey := "unlock_failures:" + code
	failures, err := s.redis.Get(ctx, failKey).Int64()
	if err != nil && err != redis.Nil {
		s.log.Warn("redis.unlock_failures.read.failed", "code", code, "error", err.Error())
	}
	if failures >= unlockFailureLimit {
		return nil, apperrors.ErrRateLimited
	}

	link, err := s.lookupLink(ctx, code)
	if err != nil {
		return nil, err
	}

	if err := s.enforceConstraints(link); err != nil {
		return nil, err
	}

	if !link.IsPasswordProtected() {
		return nil, apperrors.New(400, "This link is not password-protected.")
	}

	if err := bcrypt.CompareHashAndPassword([]byte(*link.PasswordHash), []byte(password)); err != nil {
		// Wrong password — increment failure counter.
		pipe := s.redis.Pipeline()
		pipe.Incr(ctx, failKey)
		pipe.Expire(ctx, failKey, unlockFailureTTL)
		if _, pErr := pipe.Exec(ctx); pErr != nil {
			s.log.Warn("redis.unlock_failures.incr.failed", "code", code, "error", pErr.Error())
		}
		return nil, apperrors.New(403, "invalid_password")
	}

	if err := s.incrementAndCheckClicks(ctx, code, link.MaxClicks); err != nil {
		return nil, err
	}

	go s.emitClickEvent(ctx, code, link.LongURL, cc)

	return &UnlockResult{RedirectURL: link.LongURL}, nil
}

// ── Private helpers ─────────────────────────────────────────────────────────

// lookupLink resolves a link via Redis cache first, with singleflight DB fallback on miss.
func (s *RedirectService) lookupLink(ctx context.Context, code string) (*domain.Link, error) {
	if link, err := s.getFromCache(ctx, code); err == nil {
		metrics.CacheHits.Inc()
		return link, nil
	}

	metrics.CacheMisses.Inc()

	type sfResult struct {
		link *domain.Link
		err  error
	}

	raw, sfErr, _ := s.sfGroup.Do(code, func() (any, error) {
		link, err := s.linkRepo.FindByCode(ctx, code)
		if err != nil {
			return &sfResult{nil, err}, nil
		}
		if link == nil {
			return &sfResult{nil, apperrors.ErrNotFound}, nil
		}
		s.warmCache(ctx, code, link)
		return &sfResult{link, nil}, nil
	})

	if sfErr != nil {
		return nil, sfErr
	}
	res := raw.(*sfResult)
	return res.link, res.err
}

func (s *RedirectService) getFromCache(ctx context.Context, code string) (*domain.Link, error) {
	fields, err := s.redis.HGetAll(ctx, "link:"+code).Result()
	if err != nil || len(fields) == 0 {
		return nil, fmt.Errorf("cache miss")
	}
	return parseHashFields(code, fields)
}

func (s *RedirectService) warmCache(ctx context.Context, code string, link *domain.Link) {
	fields := map[string]any{
		"long_url":   link.LongURL,
		"is_active":  fmt.Sprintf("%t", link.IsActive),
		"created_at": link.CreatedAt.UTC().Format(time.RFC3339),
	}
	if link.ExpiresAt != nil {
		fields["expires_at"] = link.ExpiresAt.UTC().Format(time.RFC3339)
	}
	if link.MaxClicks != nil {
		fields["max_clicks"] = fmt.Sprintf("%d", *link.MaxClicks)
	}
	if link.PasswordHash != nil {
		fields["password_hash"] = *link.PasswordHash
	}

	pipe := s.redis.Pipeline()
	pipe.HSet(ctx, "link:"+code, fields)
	pipe.Expire(ctx, "link:"+code, cacheTTL)
	if _, err := pipe.Exec(ctx); err != nil {
		s.log.Warn("redis.cache.warm.failed", "code", code, "error", err.Error())
	}
}

func (s *RedirectService) enforceConstraints(link *domain.Link) error {
	if !link.IsActive {
		return apperrors.ErrNotFound
	}
	if link.IsExpiredByDate() {
		return apperrors.ErrExpired
	}
	return nil
}

func (s *RedirectService) incrementAndCheckClicks(ctx context.Context, code string, maxClicks *int64) error {
	newCount, err := s.redis.Incr(ctx, "clicks:"+code).Result()
	if err != nil {
		s.log.Warn("redis.clicks.incr.failed", "code", code, "error", err.Error())
		// Serve the redirect even if Redis fails — max_clicks not enforced.
		return nil
	}
	if maxClicks != nil && newCount > *maxClicks {
		return apperrors.ErrExpired
	}
	return nil
}

func (s *RedirectService) emitClickEvent(ctx context.Context, code, longURL string, cc ClickContext) {
	utmSource, utmMedium, utmCampaign, utmTerm, utmContent := extractUTMFromURL(longURL)

	event := &domain.ClickEvent{
		EventID:     uuid.New().String(),
		RequestID:   cc.RequestID,
		Code:        code,
		ClickedAt:   time.Now().UTC().Format(time.RFC3339Nano),
		VisitorHash: visitor.Hash(cc.IP, cc.UserAgent),
		IPAddress:   cc.IP,
		UserAgent:   cc.UserAgent,
		Referrer:    cc.Referrer,
		UTMSource:   utmSource,
		UTMMedium:   utmMedium,
		UTMCampaign: utmCampaign,
		UTMTerm:     utmTerm,
		UTMContent:  utmContent,
	}
	s.emitter.Emit(event)
}

func extractUTMFromURL(rawURL string) (source, medium, campaign, term, content *string) {
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return
	}
	return visitor.ExtractUTM(parsed.RawQuery)
}

// parseHashFields converts a Redis hash map into a domain.Link.
func parseHashFields(code string, fields map[string]string) (*domain.Link, error) {
	link := &domain.Link{
		Code:     code,
		LongURL:  fields["long_url"],
		IsActive: fields["is_active"] == "true",
	}

	if v, ok := fields["expires_at"]; ok && v != "" {
		t, err := time.Parse(time.RFC3339, v)
		if err == nil {
			link.ExpiresAt = &t
		}
	}
	if v, ok := fields["max_clicks"]; ok && v != "" {
		var n int64
		if _, err := fmt.Sscanf(v, "%d", &n); err == nil {
			link.MaxClicks = &n
		}
	}
	if v, ok := fields["password_hash"]; ok && v != "" {
		link.PasswordHash = &v
	}
	if v, ok := fields["created_at"]; ok && v != "" {
		if t, err := time.Parse(time.RFC3339, v); err == nil {
			link.CreatedAt = t
		}
	}

	if link.LongURL == "" {
		return nil, apperrors.ErrNotFound
	}
	return link, nil
}
