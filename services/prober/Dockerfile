# syntax=docker/dockerfile:1.7
FROM golang:1.24-alpine AS builder

WORKDIR /src
COPY services/prober/go.mod ./
COPY services/prober/ ./

ARG VERSION=v1.0.0
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 \
    go build -trimpath -ldflags="-s -w -X main.version=${VERSION}" \
    -o /out/prober ./cmd/prober

FROM gcr.io/distroless/static-debian12:nonroot AS runtime

ARG GIT_SHA=dev
LABEL org.opencontainers.image.title="ce-polymath-prober" \
      org.opencontainers.image.revision="${GIT_SHA}" \
      org.opencontainers.image.source="https://github.com/Archer-SN/ce-polymath-platform"

COPY --from=builder /out/prober /prober

USER nonroot:nonroot
EXPOSE 8081
ENTRYPOINT ["/prober"]
