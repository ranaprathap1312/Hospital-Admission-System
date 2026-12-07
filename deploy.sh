#!/bin/sh
set -e

cd /root/Hospital-Admission-System
git pull origin main

# Build frontend inside a temporary Node 20 container
docker run --rm -v "$(pwd)/frontend:/app" -w /app node:20-alpine sh -c "npm ci --no-audit && npm run build"

# Rebuild and restart backend, node-api, and frontend
docker compose -f docker-compose.prod.yml up -d --build
