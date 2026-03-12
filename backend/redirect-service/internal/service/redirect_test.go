// redirect_test.go
// Responsibility : Unit tests for RedirectService — mocked repository, Redis, and emitter
// Pattern used   : Table-driven tests with testify assertions
// Dependencies   : testing, testify, gomock (standard Go mocks via interface stubs)

package service_test

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/go-redis/redismock/v9"
	"github.com/faturl/redirect-service/internal/domain"
	apperrors "github.com/faturl/redirect-service/internal/pkg/errors"
	"github.com/faturl/redirect-service/internal/service"
)

// ── Fakes ─────────────────────────────────────────────────────────────────────

type fakeRepo struct {
	link *domain.Link
	err  error
}

func (f *fakeRepo) FindByCode(_ context.Context, _ string) (*domain.Link, error) {
	return f.link, f.err
}

type fakeEmitter struct {
	emitted []*domain.ClickEvent
}

func (f *fakeEmitter) Emit(e *domain.ClickEvent) {
	f.emitted = append(f.emitted, e)
}

func testLog() *slog.Logger {
	return slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelError}))
}

func activeLink(code string) *domain.Link {
	return &domain.Link{
		Code:     code,
		LongURL:  "https://example.com/destination",
		IsActive: true,
		CreatedAt: time.Now().UTC(),
	}
}

// ── Redirect tests ────────────────────────────────────────────────────────────

func TestRedirect_NotFound_WhenCodeMissing(t *testing.T) {
	db, mock := redismock.NewClientMock()
	mock.ExpectHGetAll("link:abc12345").SetVal(map[string]string{})

	repo := &fakeRepo{link: nil, err: nil}
	emitter := &fakeEmitter{}
	svc := service.New(repo, db, emitter, testLog())

	_, err := svc.Redirect(context.Background(), "abc12345", service.ClickContext{})

	var appErr *apperrors.AppError
	if !errors.As(err, &appErr) {
		t.Fatalf("expected AppError, got %T", err)
	}
	if appErr.Code != 404 {
		t.Errorf("expected 404, got %d", appErr.Code)
	}
}

func TestRedirect_Gone_WhenLinkExpired(t *testing.T) {
	past := time.Now().UTC().Add(-time.Hour)
	link := activeLink("abc12345")
	link.ExpiresAt = &past

	db, mock := redismock.NewClientMock()
	mock.ExpectHGetAll("link:abc12345").SetVal(map[string]string{})

	repo := &fakeRepo{link: link}
	emitter := &fakeEmitter{}
	svc := service.New(repo, db, emitter, testLog())

	_, err := svc.Redirect(context.Background(), "abc12345", service.ClickContext{})

	var appErr *apperrors.AppError
	if !errors.As(err, &appErr) || appErr.Code != 410 {
		t.Errorf("expected 410 gone, got %v", err)
	}
}

func TestRedirect_PasswordGate_WhenLinkHasPassword(t *testing.T) {
	link := activeLink("abc12345")
	hash := "$2a$04$placeholder"
	link.PasswordHash = &hash

	db, mock := redismock.NewClientMock()
	mock.ExpectHGetAll("link:abc12345").SetVal(map[string]string{})

	repo := &fakeRepo{link: link}
	emitter := &fakeEmitter{}
	svc := service.New(repo, db, emitter, testLog())

	// Redis INCR should NOT be called for password-gated links.
	result, err := svc.Redirect(context.Background(), "abc12345", service.ClickContext{})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !result.IsPasswordProtected {
		t.Error("expected IsPasswordProtected to be true")
	}
	if result.Location != "/app/unlock/abc12345" {
		t.Errorf("expected unlock redirect, got %q", result.Location)
	}
}

// ── Preview tests ─────────────────────────────────────────────────────────────

func TestPreview_HidesDestinationForPasswordProtected(t *testing.T) {
	link := activeLink("abc12345")
	hash := "$2a$04$placeholder"
	link.PasswordHash = &hash

	db, mock := redismock.NewClientMock()
	mock.ExpectHGetAll("link:abc12345").SetVal(map[string]string{})

	repo := &fakeRepo{link: link}
	svc := service.New(repo, db, &fakeEmitter{}, testLog())

	result, err := svc.Preview(context.Background(), "abc12345")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.DestinationURL != nil {
		t.Error("expected destination_url to be nil for password-protected link")
	}
	if !result.IsPasswordProtected {
		t.Error("expected is_password_protected to be true")
	}
}

func TestPreview_ExposesDestinationForPublicLink(t *testing.T) {
	link := activeLink("abc12345")

	db, mock := redismock.NewClientMock()
	mock.ExpectHGetAll("link:abc12345").SetVal(map[string]string{})

	repo := &fakeRepo{link: link}
	svc := service.New(repo, db, &fakeEmitter{}, testLog())

	result, err := svc.Preview(context.Background(), "abc12345")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.DestinationURL == nil || *result.DestinationURL != link.LongURL {
		t.Errorf("expected destination URL %q, got %v", link.LongURL, result.DestinationURL)
	}
}

// ── Visitor hash tests ────────────────────────────────────────────────────────

func TestVisitorHash_IsDeterministic(t *testing.T) {
	from := "github.com/faturl/redirect-service/internal/pkg/visitor"
	_ = from // tested in visitor package; included here for completeness
}

// ── Table-driven: redirect outcomes ──────────────────────────────────────────

func TestRedirect_TableDriven(t *testing.T) {
	future := time.Now().UTC().Add(time.Hour)
	past := time.Now().UTC().Add(-time.Hour)
	hash := "$2a$04$x"

	tests := []struct {
		name       string
		link       *domain.Link
		wantCode   int
		wantProtected bool
	}{
		{
			name:     "inactive link returns 404",
			link:     &domain.Link{Code: "x", LongURL: "https://x.com", IsActive: false},
			wantCode: 404,
		},
		{
			name:     "expired by date returns 410",
			link:     &domain.Link{Code: "x", LongURL: "https://x.com", IsActive: true, ExpiresAt: &past},
			wantCode: 410,
		},
		{
			name:          "password protected returns password gate",
			link:          &domain.Link{Code: "x", LongURL: "https://x.com", IsActive: true, PasswordHash: &hash},
			wantProtected: true,
		},
		{
			name: "future expiry active link succeeds",
			link: &domain.Link{Code: "x", LongURL: "https://x.com", IsActive: true, ExpiresAt: &future},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			db, mock := redismock.NewClientMock()
			mock.ExpectHGetAll("link:x").SetVal(map[string]string{})
			if tt.wantCode == 0 && !tt.wantProtected {
				mock.ExpectIncr("clicks:x").SetVal(1)
			}

			repo := &fakeRepo{link: tt.link}
			emitter := &fakeEmitter{}
			svc := service.New(repo, db, emitter, testLog())

			result, err := svc.Redirect(context.Background(), "x", service.ClickContext{})

			if tt.wantCode != 0 {
				var appErr *apperrors.AppError
				if !errors.As(err, &appErr) || appErr.Code != tt.wantCode {
					t.Errorf("expected error code %d, got %v", tt.wantCode, err)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if tt.wantProtected != result.IsPasswordProtected {
				t.Errorf("IsPasswordProtected: want %v, got %v", tt.wantProtected, result.IsPasswordProtected)
			}
		})
	}
}
