// redirect_test.go
// Responsibility : Unit tests for HTTP handlers — fake service, httptest recorder
// Pattern used   : Table-driven tests with httptest.NewRecorder
// Dependencies   : testing, net/http/httptest, chi

package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/faturl/redirect-service/internal/api/handler"
	apperrors "github.com/faturl/redirect-service/internal/pkg/errors"
	"github.com/faturl/redirect-service/internal/service"
	"log/slog"
	"os"
)

// ── Fake service ──────────────────────────────────────────────────────────────

type fakeSvc struct {
	redirectResult *service.RedirectResult
	redirectErr    error
	previewResult  *service.PreviewResult
	previewErr     error
	unlockResult   *service.UnlockResult
	unlockErr      error
}

func (f *fakeSvc) Redirect(_ context.Context, _ string, _ service.ClickContext) (*service.RedirectResult, error) {
	return f.redirectResult, f.redirectErr
}
func (f *fakeSvc) Preview(_ context.Context, _ string) (*service.PreviewResult, error) {
	return f.previewResult, f.previewErr
}
func (f *fakeSvc) Unlock(_ context.Context, _, _ string, _ service.ClickContext) (*service.UnlockResult, error) {
	return f.unlockResult, f.unlockErr
}

func testLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelError}))
}

func chiCtx(req *http.Request, param, value string) *http.Request {
	rctx := chi.NewRouteContext()
	rctx.URLParams.Add(param, value)
	return req.WithContext(context.WithValue(req.Context(), chi.RouteCtxKey, rctx))
}

// ── Redirect handler tests ────────────────────────────────────────────────────

func TestRedirectHandler_Issues302OnSuccess(t *testing.T) {
	svc := &fakeSvc{redirectResult: &service.RedirectResult{Location: "https://example.com"}}
	h := handler.New(svc, testLogger())

	req := httptest.NewRequest(http.MethodGet, "/abc12345", nil)
	req = chiCtx(req, "code", "abc12345")
	w := httptest.NewRecorder()

	h.Redirect(w, req)

	if w.Code != http.StatusFound {
		t.Errorf("expected 302, got %d", w.Code)
	}
	if loc := w.Header().Get("Location"); loc != "https://example.com" {
		t.Errorf("expected Location https://example.com, got %q", loc)
	}
}

func TestRedirectHandler_Returns404WhenNotFound(t *testing.T) {
	svc := &fakeSvc{redirectErr: apperrors.ErrNotFound}
	h := handler.New(svc, testLogger())

	req := httptest.NewRequest(http.MethodGet, "/abc12345", nil)
	req = chiCtx(req, "code", "abc12345")
	w := httptest.NewRecorder()

	h.Redirect(w, req)

	if w.Code != 404 {
		t.Errorf("expected 404, got %d", w.Code)
	}
	assertJSONField(t, w.Body.Bytes(), "error", "not_found")
}

func TestRedirectHandler_Returns410WhenExpired(t *testing.T) {
	svc := &fakeSvc{redirectErr: apperrors.ErrExpired}
	h := handler.New(svc, testLogger())

	req := httptest.NewRequest(http.MethodGet, "/abc12345", nil)
	req = chiCtx(req, "code", "abc12345")
	w := httptest.NewRecorder()

	h.Redirect(w, req)

	if w.Code != 410 {
		t.Errorf("expected 410, got %d", w.Code)
	}
	assertJSONField(t, w.Body.Bytes(), "error", "expired")
}

// ── Preview handler tests ─────────────────────────────────────────────────────

func TestPreviewHandler_Returns200WithDestination(t *testing.T) {
	dest := "https://example.com"
	svc := &fakeSvc{previewResult: &service.PreviewResult{
		Code:           "abc12345",
		DestinationURL: &dest,
	}}
	h := handler.New(svc, testLogger())

	req := httptest.NewRequest(http.MethodGet, "/preview/abc12345", nil)
	req = chiCtx(req, "code", "abc12345")
	w := httptest.NewRecorder()

	h.Preview(w, req)

	if w.Code != 200 {
		t.Errorf("expected 200, got %d", w.Code)
	}
	assertJSONField(t, w.Body.Bytes(), "code", "abc12345")
}

// ── Unlock handler tests ──────────────────────────────────────────────────────

func TestUnlockHandler_Returns200OnSuccess(t *testing.T) {
	svc := &fakeSvc{unlockResult: &service.UnlockResult{RedirectURL: "https://secret.com"}}
	h := handler.New(svc, testLogger())

	body := bytes.NewBufferString(`{"password":"correct"}`)
	req := httptest.NewRequest(http.MethodPost, "/unlock/abc12345", body)
	req.Header.Set("Content-Type", "application/json")
	req = chiCtx(req, "code", "abc12345")
	w := httptest.NewRecorder()

	h.Unlock(w, req)

	if w.Code != 200 {
		t.Errorf("expected 200, got %d", w.Code)
	}
	assertJSONField(t, w.Body.Bytes(), "redirect_url", "https://secret.com")
}

func TestUnlockHandler_Returns400WhenPasswordMissing(t *testing.T) {
	svc := &fakeSvc{}
	h := handler.New(svc, testLogger())

	body := bytes.NewBufferString(`{}`)
	req := httptest.NewRequest(http.MethodPost, "/unlock/abc12345", body)
	req.Header.Set("Content-Type", "application/json")
	req = chiCtx(req, "code", "abc12345")
	w := httptest.NewRecorder()

	h.Unlock(w, req)

	if w.Code != 400 {
		t.Errorf("expected 400, got %d", w.Code)
	}
}

func TestUnlockHandler_Returns403WhenWrongPassword(t *testing.T) {
	svc := &fakeSvc{unlockErr: apperrors.New(403, "invalid_password")}
	h := handler.New(svc, testLogger())

	body := bytes.NewBufferString(`{"password":"wrong"}`)
	req := httptest.NewRequest(http.MethodPost, "/unlock/abc12345", body)
	req.Header.Set("Content-Type", "application/json")
	req = chiCtx(req, "code", "abc12345")
	w := httptest.NewRecorder()

	h.Unlock(w, req)

	if w.Code != 403 {
		t.Errorf("expected 403, got %d", w.Code)
	}
}

// ── Helpers ───────────────────────────────────────────────────────────────────

func assertJSONField(t *testing.T, body []byte, key, want string) {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal(body, &m); err != nil {
		t.Fatalf("invalid JSON body: %v — body: %s", err, strings.TrimSpace(string(body)))
	}
	got, ok := m[key]
	if !ok {
		t.Errorf("key %q not found in JSON: %s", key, body)
		return
	}
	if got != want {
		t.Errorf("field %q: want %q, got %q", key, want, got)
	}
}
