# Stage 1: Build
FROM golang:1.22-alpine AS builder

WORKDIR /build

# Cache dependencies before copying source
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-w -s" -o redirect-service ./cmd/server

# Stage 2: Runtime — minimal distroless image, non-root
FROM gcr.io/distroless/static:nonroot

WORKDIR /app
COPY --from=builder /build/redirect-service .

EXPOSE 8081

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["/app/redirect-service", "-health"] 

USER nonroot:nonroot

ENTRYPOINT ["/app/redirect-service"]
