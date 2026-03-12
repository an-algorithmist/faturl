-- V001__create_schema.sql
-- analytics-service initial schema
-- Requires: TimescaleDB extension enabled on the PostgreSQL instance

-- Enable TimescaleDB
CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;

-- ── link_owners ────────────────────────────────────────────────────────────────
-- Projection of link-service ownership state, maintained by Kafka lifecycle events.
-- Used for authorization before every analytics query.
CREATE TABLE link_owners (
    code        VARCHAR(8)               NOT NULL,
    user_id     UUID                     NOT NULL,
    created_at  TIMESTAMPTZ              NOT NULL,
    deleted_at  TIMESTAMPTZ,
    CONSTRAINT pk_link_owners PRIMARY KEY (code)
);

CREATE INDEX idx_link_owners_user_id ON link_owners (user_id);

-- ── click_events ───────────────────────────────────────────────────────────────
-- Append-only hypertable. Partitioned by clicked_at (TimescaleDB chunk interval: 1 week).
-- Analytics queries always filter by (code, clicked_at range).
CREATE TABLE click_events (
    event_id    UUID                     NOT NULL,
    code        VARCHAR(8)               NOT NULL,
    clicked_at  TIMESTAMPTZ              NOT NULL,
    visitor_hash VARCHAR(64)             NOT NULL,
    ip_address  VARCHAR(45),
    user_agent  TEXT,
    referrer    VARCHAR(2048),
    country     VARCHAR(2),
    city        VARCHAR(100),
    device_type VARCHAR(20),
    browser     VARCHAR(50),
    os          VARCHAR(50),
    utm_source  VARCHAR(255),
    utm_medium  VARCHAR(255),
    utm_campaign VARCHAR(255),
    utm_term    VARCHAR(255),
    utm_content VARCHAR(255),
    request_id  VARCHAR(36),
    created_at  TIMESTAMPTZ              NOT NULL DEFAULT NOW(),
    CONSTRAINT pk_click_events PRIMARY KEY (event_id, clicked_at)
);

-- Convert to TimescaleDB hypertable, partitioned weekly
SELECT create_hypertable('click_events', 'clicked_at', chunk_time_interval => INTERVAL '1 week');

-- Composite index covering the most common analytics query pattern
CREATE INDEX idx_click_events_code_time ON click_events (code, clicked_at DESC);
CREATE INDEX idx_click_events_code_visitor ON click_events (code, visitor_hash);

-- ── link_click_totals ──────────────────────────────────────────────────────────
-- Pre-aggregated total click count per code.
-- Updated atomically by the Kafka consumer on every click_events INSERT.
CREATE TABLE link_click_totals (
    code         VARCHAR(8)   NOT NULL,
    total_clicks BIGINT       NOT NULL DEFAULT 0,
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT pk_link_click_totals PRIMARY KEY (code)
);

-- ── purge_queue ────────────────────────────────────────────────────────────────
-- Work queue for async batch deletion of click_events when a link is purged.
CREATE TABLE purge_queue (
    code      VARCHAR(8)   NOT NULL,
    queued_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT pk_purge_queue PRIMARY KEY (code)
);
