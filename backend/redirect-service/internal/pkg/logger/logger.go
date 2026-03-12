// logger
// Responsibility : Structured JSON logger singleton using stdlib slog
// Pattern used   : Singleton initialised once in main; passed via context or DI
// Dependencies   : log/slog (stdlib Go 1.21+)

package logger

import (
	"context"
	"log/slog"
	"os"
)

type contextKey struct{}

// New creates a JSON slog logger with the given service name and log level.
func New(serviceName, level string) *slog.Logger {
	var lvl slog.Level
	if err := lvl.UnmarshalText([]byte(level)); err != nil {
		lvl = slog.LevelInfo
	}

	return slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: lvl,
		ReplaceAttr: func(_ []string, a slog.Attr) slog.Attr {
			if a.Key == slog.MessageKey {
				a.Key = "event"
			}
			return a
		},
	})).With("service", serviceName)
}

// WithContext stores the logger in the context for propagation.
func WithContext(ctx context.Context, l *slog.Logger) context.Context {
	return context.WithValue(ctx, contextKey{}, l)
}

// FromContext retrieves the logger from context, falling back to the default.
func FromContext(ctx context.Context) *slog.Logger {
	if l, ok := ctx.Value(contextKey{}).(*slog.Logger); ok {
		return l
	}
	return slog.Default()
}

// MaskEmail returns a masked email suitable for logging: ab***@domain.com.
func MaskEmail(email string) string {
	for i, ch := range email {
		if ch == '@' && i > 2 {
			return email[:2] + "***" + email[i:]
		}
	}
	return "***"
}
