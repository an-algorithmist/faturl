// visitor
// Responsibility : Compute a pseudonymous visitor hash for unique-click deduplication
// Pattern used   : Pure function — deterministic, no side effects
// Dependencies   : crypto/sha256, net/http

package visitor

import (
	"crypto/sha256"
	"fmt"
	"net"
	"net/http"
	"strings"
)

// Hash returns a 64-char hex SHA-256 hash of the visitor's IP + User-Agent.
// It is pseudonymous: the same visitor produces the same hash, but the hash
// is not reversible to the original IP.
func Hash(ip, userAgent string) string {
	h := sha256.Sum256([]byte(ip + "|" + userAgent))
	return fmt.Sprintf("%x", h)
}

// ExtractIP resolves the real client IP from X-Real-IP, X-Forwarded-For,
// or the RemoteAddr set by the upstream proxy (Traefik).
func ExtractIP(r *http.Request) string {
	if ip := r.Header.Get("X-Real-IP"); ip != "" {
		return strings.TrimSpace(ip)
	}
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		// Take the first (leftmost) address — the original client IP.
		parts := strings.SplitN(xff, ",", 2)
		return strings.TrimSpace(parts[0])
	}
	ip, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return ip
}

// ExtractUTM pulls UTM query parameters from a destination URL's raw query string.
// Returns nil for each absent parameter.
func ExtractUTM(rawQuery string) (source, medium, campaign, term, content *string) {
	if rawQuery == "" {
		return
	}
	params := make(map[string]string)
	for _, pair := range strings.Split(rawQuery, "&") {
		kv := strings.SplitN(pair, "=", 2)
		if len(kv) == 2 {
			params[kv[0]] = kv[1]
		}
	}
	source = nullable(params["utm_source"])
	medium = nullable(params["utm_medium"])
	campaign = nullable(params["utm_campaign"])
	term = nullable(params["utm_term"])
	content = nullable(params["utm_content"])
	return
}

func nullable(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}
