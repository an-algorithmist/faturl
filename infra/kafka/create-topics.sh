#!/bin/bash
# create-topics.sh
# Creates all Kafka topics required by the faturl system.
# Runs once via the kafka-init container after Kafka is healthy.
# Topic spec defined in architecture section 7.

set -e

BROKER="kafka:9092"

echo "Creating Kafka topics on ${BROKER}..."

# ── Primary topics ─────────────────────────────────────────────────────────────

kafka-topics.sh --bootstrap-server "${BROKER}" --create --if-not-exists \
  --topic link.clicked \
  --partitions 3 \
  --replication-factor 1 \
  --config retention.ms=604800000   # 7 days

kafka-topics.sh --bootstrap-server "${BROKER}" --create --if-not-exists \
  --topic link.lifecycle \
  --partitions 3 \
  --replication-factor 1 \
  --config retention.ms=604800000

kafka-topics.sh --bootstrap-server "${BROKER}" --create --if-not-exists \
  --topic link.updated \
  --partitions 1 \
  --replication-factor 1 \
  --config retention.ms=604800000

# ── Dead Letter Queues ─────────────────────────────────────────────────────────

kafka-topics.sh --bootstrap-server "${BROKER}" --create --if-not-exists \
  --topic link.clicked.dlq \
  --partitions 1 \
  --replication-factor 1 \
  --config retention.ms=2592000000  # 30 days

kafka-topics.sh --bootstrap-server "${BROKER}" --create --if-not-exists \
  --topic link.lifecycle.dlq \
  --partitions 1 \
  --replication-factor 1 \
  --config retention.ms=2592000000

echo "All topics created successfully."
kafka-topics.sh --bootstrap-server "${BROKER}" --list
