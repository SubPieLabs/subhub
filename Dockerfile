# ==============================================================================
# Stage 1: Build Next.js static export (`out/`)
# ==============================================================================
FROM node:22-alpine AS web-builder
WORKDIR /web

COPY frontend/package.json frontend/package-lock.json* ./
# Once frontend/package-lock.json is generated in a connected environment, switch to `npm ci`.
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY frontend/ ./
ENV NEXT_EXPORT=1
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run export

# ==============================================================================
# Stage 2: Python 3.12 runtime serving FastAPI + static SPA + SQLite WAL
# ==============================================================================
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    SUBHUB_DB_PATH=/data/subhub.db \
    SUBHUB_STATIC_DIR=/app/static

WORKDIR /app

# Create fixed non-root UID/GID (10001:10001) and own /data for named volumes.
RUN groupadd -g 10001 -r subhub && useradd -u 10001 -g 10001 -r -d /app -s /sbin/nologin subhub \
    && mkdir -p /data /app/static \
    && chown -R 10001:10001 /data /app

COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=10001:10001 backend/app ./app
COPY --chown=10001:10001 --from=web-builder /web/out ./static

USER 10001:10001
VOLUME ["/data"]
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=3)" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
