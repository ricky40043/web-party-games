#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

ENV_FILE="${DEPLOY_ENV_FILE:-/opt/web-party-games/.env}"
test -r "$ENV_FILE" || { echo "Cannot read $ENV_FILE"; exit 1; }
compose=(docker compose --project-name web-party-games --env-file "$ENV_FILE")
"${compose[@]}" config --quiet
"${compose[@]}" build
if ! "${compose[@]}" up -d --remove-orphans --wait --wait-timeout 90; then
    "${compose[@]}" logs --tail 80
    exit 1
fi
curl --fail --silent --show-error --max-time 10 http://localhost:8082/api/health
