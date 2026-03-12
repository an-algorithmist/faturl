// api
// Responsibility : Register all Chi routes and attach middleware
// Pattern used   : Central router — all routes defined in one place
// Dependencies   : chi, handler, middleware, prometheus

package api

import (
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/prometheus/client_golang/prometheus/promhttp"

	"github.com/faturl/redirect-service/internal/api/handler"
	"github.com/faturl/redirect-service/internal/api/middleware"
	"github.com/faturl/redirect-service/internal/service"
)

// NewRouter wires all routes and returns a configured Chi mux.
func NewRouter(
	svc service.RedirectSvc,
	version string,
	checkDB func() bool,
	log *slog.Logger,
) http.Handler {
	r := chi.NewRouter()

	r.Use(chimiddleware.RealIP)
	r.Use(chimiddleware.Recoverer)
	r.Use(middleware.RequestID)

	redirectHandler := handler.New(svc, log)
	healthHandler := handler.NewHealthHandler(version, checkDB)

	// Public redirect endpoints
	r.Get("/{code:[A-Za-z0-9]{8}}", redirectHandler.Redirect)
	r.Get("/preview/{code:[A-Za-z0-9]{8}}", redirectHandler.Preview)
	r.Post("/unlock/{code:[A-Za-z0-9]{8}}", redirectHandler.Unlock)

	// Observability
	r.Get("/health", healthHandler.Health)
	r.Handle("/metrics", promhttp.Handler())

	return r
}
