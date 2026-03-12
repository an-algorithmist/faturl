// handler
// Responsibility : HTTP handlers for GET /{code}, GET /preview/{code}, POST /unlock/{code}
// Pattern used   : Thin handler — validates input, delegates to service, maps errors to responses
// Dependencies   : chi, service, pkg/errors, middleware

package handler

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/faturl/redirect-service/internal/api/middleware"
	"github.com/faturl/redirect-service/internal/pkg/metrics"
	apperrors "github.com/faturl/redirect-service/internal/pkg/errors"
	"github.com/faturl/redirect-service/internal/pkg/visitor"
	"github.com/faturl/redirect-service/internal/service"
)

// RedirectHandler handles all public-facing redirect endpoints.
type RedirectHandler struct {
	svc service.RedirectSvc
	log *slog.Logger
}

// New creates a RedirectHandler.
func New(svc service.RedirectSvc, log *slog.Logger) *RedirectHandler {
	return &RedirectHandler{svc: svc, log: log}
}

// Redirect resolves GET /{code} and issues HTTP 302, or JSON 404/410.
func (h *RedirectHandler) Redirect(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	defer func() { metrics.RequestDuration.WithLabelValues("redirect").Observe(time.Since(start).Seconds()) }()

	code := chi.URLParam(r, "code")
	ctx := r.Context()

	result, err := h.svc.Redirect(ctx, code, clickContext(r))
	if err != nil {
		h.renderError(w, r, err)
		return
	}

	w.Header().Set("Cache-Control", "no-store")
	http.Redirect(w, r, result.Location, http.StatusFound)
}

// Preview handles GET /preview/{code} — returns metadata without redirecting.
func (h *RedirectHandler) Preview(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	defer func() { metrics.RequestDuration.WithLabelValues("preview").Observe(time.Since(start).Seconds()) }()

	code := chi.URLParam(r, "code")

	result, err := h.svc.Preview(r.Context(), code)
	if err != nil {
		h.renderError(w, r, err)
		return
	}

	renderJSON(w, http.StatusOK, map[string]any{
		"code":                 result.Code,
		"destination_url":      result.DestinationURL,
		"is_password_protected": result.IsPasswordProtected,
		"created_at":           result.CreatedAt.UTC().Format(time.RFC3339),
	})
}

// Unlock handles POST /unlock/{code} — verifies password and returns destination URL.
func (h *RedirectHandler) Unlock(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	defer func() { metrics.RequestDuration.WithLabelValues("unlock").Observe(time.Since(start).Seconds()) }()

	code := chi.URLParam(r, "code")

	var body struct {
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Password == "" {
		renderJSON(w, http.StatusBadRequest, errorBody("validation_failed", "Missing or malformed password field."))
		return
	}

	result, err := h.svc.Unlock(r.Context(), code, body.Password, clickContext(r))
	if err != nil {
		h.renderError(w, r, err)
		return
	}

	renderJSON(w, http.StatusOK, map[string]string{"redirect_url": result.RedirectURL})
}

// ── Health check ─────────────────────────────────────────────────────────────

type HealthHandler struct {
	startTime time.Time
	version   string
	checkDB   func() bool
}

// NewHealthHandler creates a HealthHandler.
func NewHealthHandler(version string, checkDB func() bool) *HealthHandler {
	return &HealthHandler{startTime: time.Now(), version: version, checkDB: checkDB}
}

// Health handles GET /health.
func (h *HealthHandler) Health(w http.ResponseWriter, r *http.Request) {
	dbStatus := "connected"
	if !h.checkDB() {
		dbStatus = "disconnected"
	}
	renderJSON(w, http.StatusOK, map[string]any{
		"status":  "ok",
		"db":      dbStatus,
		"uptime":  int64(time.Since(h.startTime).Seconds()),
		"version": h.version,
	})
}

// ── Helpers ───────────────────────────────────────────────────────────────────

func clickContext(r *http.Request) service.ClickContext {
	return service.ClickContext{
		RequestID: middleware.GetRequestID(r.Context()),
		IP:        visitor.ExtractIP(r),
		UserAgent: r.Header.Get("User-Agent"),
		Referrer:  r.Header.Get("Referer"),
	}
}

func (h *RedirectHandler) renderError(w http.ResponseWriter, r *http.Request, err error) {
	var appErr *apperrors.AppError
	if !errors.As(err, &appErr) {
		h.log.Error("unhandled.error", "path", r.URL.Path, "error", err.Error())
		renderJSON(w, http.StatusInternalServerError,
			errorBody("internal_server_error", "An unexpected error occurred."))
		return
	}

	var msg string
	switch appErr.Code {
	case 404:
		msg = "This short link does not exist or has been disabled."
	case 410:
		msg = "This short link has expired."
	case 403:
		msg = "The password is incorrect."
	case 429:
		w.Header().Set("Retry-After", "60")
		msg = "Too many requests. Try again later."
	default:
		msg = appErr.Message
	}

	if appErr.Err != nil {
		h.log.Warn("app.error", "code", appErr.Code, "error", appErr.Err.Error())
	}

	renderJSON(w, appErr.Code, map[string]string{
		"error":   appErr.Message,
		"message": msg,
	})
}

func renderJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		return
	}
}

func errorBody(errCode, message string) map[string]string {
	return map[string]string{"error": errCode, "message": message}
}
