#!/usr/bin/env bash
# Proves a backup can really be restored: fills a throwaway local Supabase,
# backs it up, destroys it, restores it, then signs in and checks everything
# is back. Local only. Needs `./scripts/supabase.sh start` first, and WIPES it.
set -euo pipefail
cd "$(dirname "$0")/.."

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
EXCLUDE=studio,imgproxy,logflare,vector,edge-runtime,postgres-meta,supavisor

eval "$(./scripts/supabase.sh status -o env 2>/dev/null | grep -E '^(API_URL|DB_URL|PUBLISHABLE_KEY|SECRET_KEY)=' | sed 's/^/export /')"
: "${API_URL:?}" "${DB_URL:?}" "${PUBLISHABLE_KEY:?}" "${SECRET_KEY:?}"
case "$API_URL" in http://127.0.0.1:*|http://localhost:*) ;; *) echo "Not a local Supabase: $API_URL" >&2; exit 1 ;; esac

# Row count and content of every table people's data lives in. File rows are
# checked by downloading instead: putting a file back changes its row.
fingerprint() {
  psql "$DB_URL" -X -At -v ON_ERROR_STOP=1 <<'SQL'
select format('select %L, count(*), md5(coalesce(string_agg(t::text, %L order by t::text), %L)) from %I.%I t;', schemaname || '.' || tablename, '|', '', schemaname, tablename)
from pg_tables where schemaname in ('public', 'private') or (schemaname, tablename) in (('auth', 'users'), ('auth', 'identities'), ('storage', 'buckets'))
order by 1 \gexec
SQL
}

node scripts/restore-drill.mjs seed "$WORK/state.json"
fingerprint > "$WORK/before"

BACKUP_DB_URL="$DB_URL" BACKUP_API_URL="$API_URL" SUPABASE_SECRET_KEY="$SECRET_KEY" BACKUP_DIR="$WORK/backups" ./scripts/backup-db.sh
BACKUP="$(ls -d "$WORK"/backups/*)"

echo "Checking that a restore over existing accounts is refused"
if RESTORE_DB_URL="$DB_URL" RESTORE_API_URL="$API_URL" SUPABASE_SECRET_KEY="$SECRET_KEY" ./scripts/restore-db.sh "$BACKUP"; then
  echo "restore-db.sh should have refused" >&2; exit 1
fi

echo "Destroying the database and its files"
./scripts/supabase.sh stop --no-backup
./scripts/supabase.sh start --exclude "$EXCLUDE" >/dev/null

RESTORE_DB_URL="$DB_URL" RESTORE_API_URL="$API_URL" SUPABASE_SECRET_KEY="$SECRET_KEY" ./scripts/restore-db.sh "$BACKUP"
fingerprint > "$WORK/after"
diff "$WORK/before" "$WORK/after"
node scripts/restore-drill.mjs verify "$WORK/state.json"
echo "The restored copy matches: $(wc -l < "$WORK/after") tables."
