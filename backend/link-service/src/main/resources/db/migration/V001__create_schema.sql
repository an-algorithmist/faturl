-- ============================================================
-- V001__create_schema.sql
-- Initial schema for link-service: links, link_tags, outbox
-- ============================================================

-- ============================================================
-- links
-- ============================================================
CREATE TABLE links (
    id              UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    code            VARCHAR(8)      NOT NULL,
    long_url        TEXT            NOT NULL,
    long_url_hash   VARCHAR(64)     NOT NULL,
    user_id         UUID            NOT NULL,
    is_active       BOOLEAN         NOT NULL DEFAULT true,
    expires_at      TIMESTAMPTZ,
    max_clicks      INTEGER,
    password_hash   VARCHAR(255),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT now(),
    deleted_at      TIMESTAMPTZ,

    CONSTRAINT uq_links_code UNIQUE (code)
);

-- Per-user dedup index: only one active link per (user, URL hash)
CREATE UNIQUE INDEX idx_links_dedup
    ON links (user_id, long_url_hash)
    WHERE deleted_at IS NULL;

-- User listing queries sorted by created_at
CREATE INDEX idx_links_user_active
    ON links (user_id, created_at DESC)
    WHERE deleted_at IS NULL;

-- Auto-purge scheduler index
CREATE INDEX idx_links_auto_purge
    ON links (deleted_at)
    WHERE deleted_at IS NOT NULL;

-- ============================================================
-- link_tags
-- ============================================================
CREATE TABLE link_tags (
    id          UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    link_id     UUID            NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    tag         VARCHAR(50)     NOT NULL,
    created_at  TIMESTAMPTZ     NOT NULL DEFAULT now(),

    CONSTRAINT uq_link_tags UNIQUE (link_id, tag)
);

CREATE INDEX idx_link_tags_tag ON link_tags (tag);
CREATE INDEX idx_link_tags_link_id ON link_tags (link_id);

-- ============================================================
-- outbox (Transactional Outbox pattern)
-- ============================================================
CREATE TABLE outbox (
    id              UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    aggregate_type  VARCHAR(50)     NOT NULL,
    aggregate_id    VARCHAR(50)     NOT NULL,
    event_type      VARCHAR(100)    NOT NULL,
    payload         JSONB           NOT NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT now(),
    published_at    TIMESTAMPTZ,
    retry_count     INTEGER         NOT NULL DEFAULT 0,
    last_error      TEXT
);

-- Poller index: fetches unpublished events with retry cap
CREATE INDEX idx_outbox_unpublished
    ON outbox (created_at)
    WHERE published_at IS NULL AND retry_count < 10;
