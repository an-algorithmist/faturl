#!/bin/bash
# 01-init.sh
# Runs inside the PostgreSQL container on first start.
# Reads passwords from the Docker env vars passed via docker-compose.yml.

set -e

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "postgres" <<-EOSQL
    -- link-service database + user
    CREATE USER ${LINK_DB_USER:-link_user} WITH PASSWORD '${LINK_DB_PASSWORD}';
    CREATE DATABASE link_db OWNER ${LINK_DB_USER:-link_user};
    GRANT ALL PRIVILEGES ON DATABASE link_db TO ${LINK_DB_USER:-link_user};

    -- redirect-service read-only user (SELECT on links granted post-migration)
    CREATE USER ${REDIRECT_DB_USER:-redirect_user} WITH PASSWORD '${REDIRECT_DB_PASSWORD}';
    GRANT CONNECT ON DATABASE link_db TO ${REDIRECT_DB_USER:-redirect_user};

    -- Keycloak database + user
    CREATE USER ${KEYCLOAK_DB_USER:-keycloak_user} WITH PASSWORD '${KEYCLOAK_DB_PASSWORD}';
    CREATE DATABASE keycloak_db OWNER ${KEYCLOAK_DB_USER:-keycloak_user};
    GRANT ALL PRIVILEGES ON DATABASE keycloak_db TO ${KEYCLOAK_DB_USER:-keycloak_user};
EOSQL

echo "PostgreSQL databases and users created."
