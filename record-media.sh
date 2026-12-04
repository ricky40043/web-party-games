#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"
export PATH="/opt/homebrew/bin:/usr/local/go/bin:/usr/local/bin:$PATH"

node_supported() {
  command -v node >/dev/null && node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 20 ? 1 : 0)'
}

if ! node_supported; then
  if ! command -v brew >/dev/null; then
    printf '%s\n' '需要 Node.js 20 以上。請先安裝 Node.js 或 Homebrew。' >&2
    exit 1
  fi
  brew install node
  hash -r
  if ! node_supported; then
    printf '%s\n' '找不到新版 Node.js，請確認 Homebrew 的 bin 路徑。' >&2
    exit 1
  fi
fi
exec node scripts/record-media.mjs "$@"
