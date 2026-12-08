#!/bin/sh
# Runs the Go API this server was ported from, to see what Go answered: on PORT
# (8070), against a fresh fitness_go database it migrates on startup. Builds
# it once from the last commit that has it (a58adc6) into tmp/go-api. Needs Go
# and Postgres (npm run db:up).
#
#   npm run go-api
#   curl -i -X POST localhost:8070/auth/signup -d '{"email": ...} x'
set -eu
cd "$(dirname "$0")/.."

COMMIT=a58adc6
PORT=${PORT:-8070}
DIR=tmp/go-api
BIN=$DIR/api-$COMMIT

command -v go >/dev/null || { echo "go-api: needs Go (brew install go)" >&2; exit 1; }

if [ ! -x "$BIN" ]; then
  echo "go-api: building the Go API from $COMMIT"
  rm -rf "$DIR/src"
  mkdir -p "$DIR/src"
  # From the repo root: run in server/, git archive would take only server/.
  git -C .. archive "$COMMIT" backend >"$DIR/src.tar"
  tar -x -C "$DIR/src" -f "$DIR/src.tar"
  (cd "$DIR/src/backend" && go build -o "../../api-$COMMIT" ./cmd/api)
fi

psql() {
  docker compose -f ../docker-compose.yml exec -T postgres psql -q -U fitness -d fitness "$@"
}
psql -c 'SET client_min_messages = warning' -c 'DROP DATABASE IF EXISTS fitness_go WITH (FORCE)' -c 'CREATE DATABASE fitness_go' ||
  { echo "go-api: no Postgres; start it with npm run db:up" >&2; exit 1; }

holder=$(lsof -t -nP -iTCP:"$PORT" -sTCP:LISTEN || true)
[ -n "$holder" ] && kill $holder

echo "go-api: Go API on :$PORT, database fitness_go"
PORT=$PORT \
  DATABASE_URL="postgres://fitness:fitness@localhost:5432/fitness_go?sslmode=disable" \
  JWT_SECRET=${JWT_SECRET:-dev-only-secret-change-me-0123456789} \
  exec "$BIN"
