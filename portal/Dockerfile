# syntax=docker/dockerfile:1.7
FROM node:22-bookworm-slim AS builder

WORKDIR /workspace

# Copy curriculum, docs, and portal sources from monorepo root context
COPY curriculum/ ./curriculum/
COPY docs/ ./docs/
COPY GLOSSARY.md ./GLOSSARY.md
COPY portal/package.json portal/package-lock.json* ./portal/

WORKDIR /workspace/portal
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund

COPY portal/ ./

# Enforce curriculum DAG & schema validation during container build
RUN node ../curriculum/scripts/validate.mjs
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime

ARG GIT_SHA=dev
LABEL org.opencontainers.image.title="ce-polymath-portal" \
      org.opencontainers.image.revision="${GIT_SHA}" \
      org.opencontainers.image.source="https://github.com/Archer-SN/ce-polymath-platform"

COPY portal/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /workspace/portal/dist /usr/share/nginx/html

USER 101
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
