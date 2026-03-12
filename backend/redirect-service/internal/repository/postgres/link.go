// postgres
// Responsibility : PostgreSQL implementation of LinkRepository — read-only SELECT on links table
// Pattern used   : Repository pattern — no business logic, returns domain types
// Dependencies   : sqlx, lib/pq, domain

package postgres

import (
	"context"
	"database/sql"
	"errors"

	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"

	"github.com/faturl/redirect-service/internal/domain"
)

// linkRow maps database columns to Go fields.
type linkRow struct {
	Code         string         `db:"code"`
	LongURL      string         `db:"long_url"`
	IsActive     bool           `db:"is_active"`
	ExpiresAt    sql.NullTime   `db:"expires_at"`
	MaxClicks    sql.NullInt64  `db:"max_clicks"`
	PasswordHash sql.NullString `db:"password_hash"`
	CreatedAt    sql.NullTime   `db:"created_at"`
}

// LinkRepo is a read-only PostgreSQL repository for link lookups.
type LinkRepo struct {
	db *sqlx.DB
}

// New creates a LinkRepo. The caller is responsible for passing a db opened with
// a read-only PostgreSQL user (SELECT-only on the links table).
func New(db *sqlx.DB) *LinkRepo {
	return &LinkRepo{db: db}
}

const findByCodeQuery = `
	SELECT code, long_url, is_active, expires_at, max_clicks, password_hash, created_at
	FROM links
	WHERE code = $1 AND deleted_at IS NULL
	LIMIT 1
`

// FindByCode queries PostgreSQL for a non-deleted link by its short code.
// Returns nil, nil when the code is not found.
func (r *LinkRepo) FindByCode(ctx context.Context, code string) (*domain.Link, error) {
	var row linkRow
	err := r.db.GetContext(ctx, &row, findByCodeQuery, code)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return rowToDomain(&row), nil
}

func rowToDomain(row *linkRow) *domain.Link {
	link := &domain.Link{
		Code:     row.Code,
		LongURL:  row.LongURL,
		IsActive: row.IsActive,
	}
	if row.ExpiresAt.Valid {
		t := row.ExpiresAt.Time
		link.ExpiresAt = &t
	}
	if row.MaxClicks.Valid {
		link.MaxClicks = &row.MaxClicks.Int64
	}
	if row.PasswordHash.Valid && row.PasswordHash.String != "" {
		link.PasswordHash = &row.PasswordHash.String
	}
	if row.CreatedAt.Valid {
		link.CreatedAt = row.CreatedAt.Time
	}
	return link
}
