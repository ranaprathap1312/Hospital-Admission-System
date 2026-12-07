#!/bin/sh
set -e

cd /root/Hospital-Admission-System
git fetch origin main
git reset --hard origin/main

# Build frontend inside a temporary Node 22 container
docker run --rm -v "$(pwd)/frontend:/app" -w /app -e NODE_OPTIONS="--max-old-space-size=4096" node:22-alpine sh -c "npm install --no-audit && npm run build"

# Rebuild and restart backend, node-api, and frontend
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml up -d --force-recreate frontend
