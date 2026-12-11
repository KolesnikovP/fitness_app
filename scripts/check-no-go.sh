#!/bin/sh
# Fails when server/ or packages/contracts mentions Go, golang, backend/ or a
# .go file (#147): the backend describes itself, not the program it replaced.
# Tracked files only. Run from anywhere: npm run check:no-go at the repo root.
set -eu
cd "$(dirname "$0")/.."

if git grep -nP -e '\bGo\b' -e '(?i)golang' -e 'backend/' -e '\w\.go\b' -- server packages/contracts; then
  echo >&2
  echo "check-no-go: server/ and packages/contracts must not mention Go (see #147)." >&2
  exit 1
fi
