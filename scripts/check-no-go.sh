#!/bin/sh
# Fails when server/ or packages/contracts mentions Go, golang, backend/ or a
# .go file, or names something after Go (goInt, GO_VERSION) (#147): the
# backend describes itself, not the program it replaced.
# Tracked files only. Run from anywhere: npm run check:no-go at the repo root.
set -eu
cd "$(dirname "$0")/.."

# git grep exits 0 on a match, 1 on none, and 128 on an error (such as a git
# built without PCRE), which must fail the check too.
status=0
git grep -nP -e '\bGo\b' -e '\bGO(\b|_)' -e '\bgo[A-Z]' -e '(?i)golang' -e 'backend/' -e '\w\.go\b' -- server packages/contracts || status=$?
case $status in
  0)
    echo >&2
    echo "check-no-go: server/ and packages/contracts must not mention Go (see #147)." >&2
    exit 1
    ;;
  1) ;;
  *)
    echo "check-no-go: git grep failed (exit $status)." >&2
    exit "$status"
    ;;
esac
