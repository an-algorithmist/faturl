// errors
// Responsibility : Typed application errors mapped to HTTP status codes
// Pattern used   : Sentinel error values with HTTP code — handlers type-switch on AppError
// Dependencies   : errors (stdlib)

package errors

import "fmt"

// AppError carries an HTTP status code alongside an error message.
// Handlers inspect Code to decide the response status; Err is logged internally.
type AppError struct {
	Code    int
	Message string
	Err     error
}

func (e *AppError) Error() string { return e.Message }
func (e *AppError) Unwrap() error { return e.Err }

// Sentinel errors — wrap with Wrap() if you have an underlying cause to preserve.
var (
	ErrNotFound          = &AppError{Code: 404, Message: "not_found"}
	ErrExpired           = &AppError{Code: 410, Message: "expired"}
	ErrUnauthorized      = &AppError{Code: 401, Message: "unauthorized"}
	ErrForbidden         = &AppError{Code: 403, Message: "forbidden"}
	ErrValidation        = &AppError{Code: 400, Message: "validation_failed"}
	ErrRateLimited       = &AppError{Code: 429, Message: "too_many_requests"}
	ErrServiceUnavailable = &AppError{Code: 503, Message: "service_unavailable"}
	ErrInternal          = &AppError{Code: 500, Message: "internal_server_error"}
)

// Wrap creates a new AppError preserving the original error for logging.
func Wrap(base *AppError, cause error) *AppError {
	return &AppError{Code: base.Code, Message: base.Message, Err: cause}
}

// New creates a one-off AppError with a custom code and message.
func New(code int, message string) *AppError {
	return &AppError{Code: code, Message: message}
}

// Errorf creates an AppError with a formatted message wrapping an underlying cause.
func Errorf(base *AppError, cause error, format string, args ...any) *AppError {
	return &AppError{
		Code:    base.Code,
		Message: fmt.Sprintf(format, args...),
		Err:     cause,
	}
}
