#!/usr/bin/env bash
# Verifies Node.js and npm/npx are usable for this project (client onboarding helper).
set -euo pipefail

MIN_NODE_MAJOR=20

need_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    printf 'Missing command: %s\n' "$1" >&2
    printf 'See docs/PREREQUISITES.md for install steps.\n' >&2
    exit 1
  fi
}

need_cmd node
need_cmd npm

node_major="$(node -p "parseInt(process.versions.node.split('.')[0], 10)")"
if [[ "$node_major" -lt "$MIN_NODE_MAJOR" ]]; then
  printf 'Node.js %s is too old; need %s or newer (LTS recommended).\n' \
    "$(node -v)" "$MIN_NODE_MAJOR" >&2
  printf 'See docs/PREREQUISITES.md\n' >&2
  exit 1
fi

printf 'OK: node %s, npm %s\n' "$(node -v)" "$(npm -v)"

if command -v npx >/dev/null 2>&1; then
  printf 'OK: npx %s\n' "$(npx -v)"
else
  printf 'WARN: npx not on PATH; you can use ./node_modules/.bin/wrangler after npm install.\n' >&2
fi

if [[ -d node_modules ]]; then
  if [[ -x node_modules/.bin/wrangler ]]; then
    printf 'OK: local wrangler at node_modules/.bin/wrangler\n'
  else
    printf 'Run: npm install\n' >&2
  fi
else
  printf 'Run: npm install (node_modules not found)\n' >&2
fi
