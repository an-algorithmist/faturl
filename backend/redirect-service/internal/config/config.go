// config
// Responsibility : Load and validate all configuration from environment variables on startup
// Pattern used   : Typed config struct — fail fast if required vars are missing
// Dependencies   : os, strconv

package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

// Config holds the complete runtime configuration for redirect-service.
type Config struct {
	ServerPort      string
	DatabaseURL     string
	RedisURL        string
	KafkaBootstrap  []string
	BaseURL         string

	// PostgreSQL connection pool settings
	DBMaxOpenConns    int
	DBMaxIdleConns    int
	DBConnMaxLifetime time.Duration

	// Ring buffer capacity (events)
	RingBufferSize int

	// Version embedded at build time or read from env
	Version string
}

// Load reads all required environment variables and returns a validated Config.
// It panics on any missing required variable — intentional fail-fast on misconfiguration.
func Load() *Config {
	c := &Config{
		ServerPort:        getEnvOrDefault("SERVER_PORT", "8081"),
		DatabaseURL:       requireEnv("LINKS_DB_URL"),
		RedisURL:          requireEnv("REDIS_URL"),
		KafkaBootstrap:    strings.Split(requireEnv("KAFKA_BOOTSTRAP_SERVERS"), ","),
		BaseURL:           getEnvOrDefault("BASE_URL", "http://localhost:8080"),
		DBMaxOpenConns:    getEnvInt("DB_MAX_OPEN_CONNS", 50),
		DBMaxIdleConns:    getEnvInt("DB_MAX_IDLE_CONNS", 10),
		DBConnMaxLifetime: getEnvDuration("DB_CONN_MAX_LIFETIME", 5*time.Minute),
		RingBufferSize:    getEnvInt("RING_BUFFER_SIZE", 30000),
		Version:           getEnvOrDefault("APP_VERSION", "dev"),
	}
	return c
}

func requireEnv(key string) string {
	v := os.Getenv(key)
	if v == "" {
		panic(fmt.Sprintf("required environment variable %q is not set", key))
	}
	return v
}

func getEnvOrDefault(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		panic(fmt.Sprintf("env var %q must be an integer, got %q", key, v))
	}
	return n
}

func getEnvDuration(key string, fallback time.Duration) time.Duration {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	d, err := time.ParseDuration(v)
	if err != nil {
		panic(fmt.Sprintf("env var %q must be a duration (e.g. 5m), got %q", key, v))
	}
	return d
}

// Validate returns an error if the config is internally inconsistent.
func (c *Config) Validate() error {
	var errs []string
	if c.DBMaxOpenConns < c.DBMaxIdleConns {
		errs = append(errs, "DB_MAX_OPEN_CONNS must be >= DB_MAX_IDLE_CONNS")
	}
	if c.RingBufferSize < 100 {
		errs = append(errs, "RING_BUFFER_SIZE must be >= 100")
	}
	if len(errs) > 0 {
		return errors.New(strings.Join(errs, "; "))
	}
	return nil
}
