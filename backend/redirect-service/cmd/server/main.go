// main
// Responsibility : Entry point — wires all dependencies, starts HTTP server, handles graceful shutdown
// Pattern used   : Explicit dependency injection in main; no init() with side effects
// Dependencies   : config, all internal packages

package main

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
	"github.com/redis/go-redis/v9"

	"github.com/faturl/redirect-service/internal/api"
	"github.com/faturl/redirect-service/internal/config"
	"github.com/faturl/redirect-service/internal/events/producer"
	"github.com/faturl/redirect-service/internal/pkg/logger"
	"github.com/faturl/redirect-service/internal/repository/postgres"
	"github.com/faturl/redirect-service/internal/service"
)

func main() {
	cfg := config.Load()
	if err := cfg.Validate(); err != nil {
		fmt.Fprintf(os.Stderr, "config validation failed: %v\n", err)
		os.Exit(1)
	}

	log := logger.New("redirect-service", "info")

	db := mustOpenDB(cfg, log)
	defer db.Close()

	redisClient := mustConnectRedis(cfg, log)
	defer redisClient.Close()

	ringBuf := producer.NewRingBuffer(cfg.RingBufferSize)

	kafkaProducer, err := producer.NewKafkaProducer(cfg.KafkaBootstrap, ringBuf, log)
	if err != nil {
		log.Error("kafka.producer.init.failed", "error", err.Error())
		os.Exit(1)
	}
	defer kafkaProducer.Close()

	linkRepo := postgres.New(db)
	svc := service.New(linkRepo, redisClient, kafkaProducer, log)

	checkDB := func() bool {
		return db.PingContext(context.Background()) == nil
	}

	router := api.NewRouter(svc, cfg.Version, checkDB, log)

	// Start the ring buffer drain goroutine.
	drainCtx, cancelDrain := context.WithCancel(context.Background())
	defer cancelDrain()
	go kafkaProducer.StartDrainLoop(drainCtx)

	srv := &http.Server{
		Addr:         ":" + cfg.ServerPort,
		Handler:      router,
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	// Start server in a goroutine and wait for termination signal.
	serverErr := make(chan error, 1)
	go func() {
		log.Info("server.starting", "port", cfg.ServerPort, "version", cfg.Version)
		serverErr <- srv.ListenAndServe()
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGTERM, syscall.SIGINT)

	select {
	case err := <-serverErr:
		log.Error("server.failed", "error", err.Error())
		os.Exit(1)
	case sig := <-quit:
		log.Info("server.shutting.down", "signal", sig.String())
	}

	// Graceful shutdown: stop accepting new requests, finish in-flight, close resources.
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Error("server.shutdown.failed", "error", err.Error())
	}

	cancelDrain()
	log.Info("server.stopped")
}

func mustOpenDB(cfg *config.Config, log *slog.Logger) *sqlx.DB {
	db, err := sqlx.Open("postgres", cfg.DatabaseURL)
	if err != nil {
		log.Error("db.open.failed", "error", err.Error())
		os.Exit(1)
	}

	db.SetMaxOpenConns(cfg.DBMaxOpenConns)
	db.SetMaxIdleConns(cfg.DBMaxIdleConns)
	db.SetConnMaxLifetime(cfg.DBConnMaxLifetime)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := db.PingContext(ctx); err != nil {
		log.Error("db.ping.failed", "error", err.Error())
		os.Exit(1)
	}

	log.Info("db.connected", "max_open_conns", cfg.DBMaxOpenConns)
	return db
}

func mustConnectRedis(cfg *config.Config, log *slog.Logger) *redis.Client {
	opts, err := redis.ParseURL(cfg.RedisURL)
	if err != nil {
		log.Error("redis.parse.url.failed", "error", err.Error())
		os.Exit(1)
	}

	client := redis.NewClient(opts)

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if err := client.Ping(ctx).Err(); err != nil {
		// Redis failure is not fatal at startup — redirect-service degrades gracefully.
		log.Warn("redis.ping.failed.at.startup degraded mode active", "error", err.Error())
	} else {
		log.Info("redis.connected")
	}

	return client
}

