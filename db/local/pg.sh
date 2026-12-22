#!/usr/bin/env bash
# Local PostgreSQL for development: one data dir, bootstrap roles + migrations in version order.
# Usage: db/local/pg.sh {up|init|start|stop|status|migrate|reset|psql [role]}
# shortcut: trust auth on 127.0.0.1 only (dev DB, fake data); switch to scram passwords before any shared or remote use.
set -euo pipefail

REPO=$(cd "$(dirname "$0")/../.." && pwd)
PG_BIN=${PG_BIN:-$HOME/.local/opt/postgresql-17/bin}
PSQL=${PSQL:-$HOME/.local/opt/pgclient/pgserver/pginstall/bin/psql}
[ -x "$PSQL" ] || PSQL=$(command -v psql || echo missing-psql)
PGDATA=${PGDATA:-$HOME/.local/share/o2o-booking/pgdata}
PGPORT=${PGPORT:-54329}
LOG=$PGDATA.log

need() { [ -x "$1" ] || { echo "not found: $1 (see db/local/README.md)" >&2; exit 1; }; }
q() { "$PSQL" -h 127.0.0.1 -p "$PGPORT" -v ON_ERROR_STOP=1 -q "$@"; }
running() { [ -e "$PGDATA/PG_VERSION" ] && "$PG_BIN/pg_ctl" -D "$PGDATA" status >/dev/null 2>&1; }

cmd_init() {
  need "$PG_BIN/initdb"
  if [ -e "$PGDATA/PG_VERSION" ]; then echo "already initialised: $PGDATA"; return; fi
  mkdir -p "$(dirname "$PGDATA")"
  "$PG_BIN/initdb" -D "$PGDATA" -U postgres -A trust --locale=C.UTF-8 -E UTF8 >/dev/null
  echo "initialised: $PGDATA"
}

cmd_start() {
  need "$PG_BIN/pg_ctl"
  if running; then echo "already running on 127.0.0.1:$PGPORT"; return; fi
  "$PG_BIN/pg_ctl" -D "$PGDATA" -l "$LOG" -w \
    -o "-p $PGPORT -c listen_addresses=127.0.0.1 -k $PGDATA" start >/dev/null
  echo "running on 127.0.0.1:$PGPORT (log: $LOG)"
}

cmd_stop() {
  if running; then "$PG_BIN/pg_ctl" -D "$PGDATA" -m fast stop >/dev/null; fi
  echo "stopped"
}

cmd_status() {
  if running; then echo "running on 127.0.0.1:$PGPORT, data: $PGDATA"; else echo "not running"; fi
}

cmd_migrate() {
  need "$PSQL"
  if [ "$(q -U postgres -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='o2o'")" != 1 ]; then
    q -U postgres -d postgres -f "$REPO/db/bootstrap/00_roles.sql"
    echo "bootstrap applied"
  fi
  q -U postgres -d o2o -c "CREATE TABLE IF NOT EXISTS public.local_migration (
      version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
  local f v
  for f in $(ls "$REPO"/db/migration/V*.sql | sort -V); do
    v=$(basename "$f" | cut -d_ -f1)
    [ "$(q -U postgres -d o2o -tAc "SELECT 1 FROM public.local_migration WHERE version='$v'")" = 1 ] && continue
    q -U o2o_migrator -d o2o -1 -f "$f"
    q -U postgres -d o2o -c "INSERT INTO public.local_migration (version) VALUES ('$v')"
    echo "applied $(basename "$f")"
  done
  echo "migrations up to date"
}

cmd_reset() {
  read -r -p "Delete all local DB data in $PGDATA? [y/N] " a
  [ "$a" = y ] || { echo "cancelled"; return; }
  cmd_stop; rm -rf "$PGDATA" "$LOG"; cmd_init; cmd_start; cmd_migrate
}

cmd_psql() { need "$PSQL"; "$PSQL" -h 127.0.0.1 -p "$PGPORT" -U "${1:-postgres}" -d o2o; }

case "${1:-}" in
  up) cmd_init; cmd_start; cmd_migrate ;;
  init) cmd_init ;; start) cmd_start ;; stop) cmd_stop ;; status) cmd_status ;;
  migrate) cmd_migrate ;; reset) cmd_reset ;; psql) cmd_psql "${2:-}" ;;
  *) echo "usage: $0 {up|init|start|stop|status|migrate|reset|psql [role]}" >&2; exit 2 ;;
esac
