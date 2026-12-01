#!/usr/bin/env bash
# 本機開發：後端 :8082 + 前端 :3355（Vite proxy /ws 與 /api 到後端）
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/go/bin:$PATH"
cd "$(dirname "$0")"
(cd backend && go run ./cmd) &
BACK=$!
trap 'kill $BACK 2>/dev/null' EXIT
cd frontend && npm run dev
