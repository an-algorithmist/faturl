# ── Stage 1: Build (Vite) ──────────────────────────────────────────────────
FROM node:20-alpine AS builder

ARG VITE_API_BASE_URL=http://localhost:8088
ARG VITE_KEYCLOAK_URL=http://localhost:8088
ARG VITE_KEYCLOAK_REALM=faturl
ARG VITE_KEYCLOAK_CLIENT_ID=faturl-spa
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_KEYCLOAK_URL=$VITE_KEYCLOAK_URL
ENV VITE_KEYCLOAK_REALM=$VITE_KEYCLOAK_REALM
ENV VITE_KEYCLOAK_CLIENT_ID=$VITE_KEYCLOAK_CLIENT_ID

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --prefer-offline

COPY . .
RUN npm run build

# ── Stage 2: Serve (Nginx) ─────────────────────────────────────────────────
FROM nginx:alpine AS runner

COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://localhost/ || exit 1
