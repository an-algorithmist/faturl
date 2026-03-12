// repository
// Responsibility : Define the repository contract consumed by the service layer
// Pattern used   : Interface defined at point of use (consuming package)
// Dependencies   : context, domain

package repository

import (
	"context"

	"github.com/faturl/redirect-service/internal/domain"
)

// LinkRepository defines read-only access to link data.
// The redirect-service never mutates the links table.
type LinkRepository interface {
	// FindByCode fetches a non-deleted link by its short code.
	// Returns nil, nil when the code does not exist or the link is soft-deleted.
	FindByCode(ctx context.Context, code string) (*domain.Link, error)
}
