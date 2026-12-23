#!/usr/bin/env bash
# Puts a backup made by backup-db.sh into a NEW, EMPTY Supabase project.
# It refuses to touch a project that already has accounts, so it can't
# overwrite the live one.
#
#   1. Create a new project at https://supabase.com/dashboard (same region).
#   2. Copy its connection string: Connect > Session pooler, with the password filled in.
#   3. Copy a secret key: Project Settings > API Keys > Secret keys.
#   4. Run:
#        RESTORE_DB_URL='postgresql://...' \
#        RESTORE_API_URL='https://<new project>.supabase.co' \
#        SUPABASE_SECRET_KEY='...' \
#        ./scripts/restore-db.sh ~/onehome-backups/<date>
#   5. Point the app at the new project: change supabaseUrl and supabasePublishableKey
#      in app.json. Copy the sign-in settings (URLs, Google, Apple, email sender)
#      across in the dashboard; those aren't part of a backup.
#
# Needs Docker Desktop and psql (part of PostgreSQL).
set -euo pipefail

FROM="$(cd "${1:?Say which backup folder to restore}" && pwd)"
cd "$(dirname "$0")/.."
: "${RESTORE_DB_URL:?Set RESTORE_DB_URL (see the comments at the top)}"
: "${RESTORE_API_URL:?Set RESTORE_API_URL (see the comments at the top)}"
[ -s "$FROM/data.sql" ] || { echo "No data.sql in $FROM" >&2; exit 1; }
if [ -d "$FROM/files" ]; then
  : "${SUPABASE_SECRET_KEY:?This backup has uploaded files, so set SUPABASE_SECRET_KEY for the new project}"
fi

sql() { psql "$RESTORE_DB_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }

if [ "$(sql -Atc 'select count(*) from auth.users')" != "0" ]; then
  echo "That project already has accounts. Restore only into a new, empty project." >&2
  exit 1
fi

echo "1/3 Tables and rules"
./scripts/supabase.sh db push --yes "--remote=$RESTORE_DB_URL"

echo "2/3 Accounts and family data"
# Migrations add a few rows of their own (such as the file areas). Clear those
# first so the backup's rows go in as they were. All or nothing.
sql --single-transaction \
  -c "set session_replication_role = replica" \
  -c "do \$\$ declare t text; begin
        select string_agg(format('%I.%I', schemaname, tablename), ', ') into t
          from pg_tables where schemaname in ('public', 'private');
        execute 'truncate ' || t;
        delete from storage.buckets;
      end \$\$" \
  -f "$FROM/data.sql" >/dev/null

echo "3/3 Uploaded files"
if [ -d "$FROM/files" ]; then
  OWNERS="$(mktemp)"
  trap 'rm -f "$OWNERS"' EXIT
  sql -c "\\copy (select bucket_id, name, owner_id from storage.objects) to '$OWNERS' csv"
  STORAGE_URL="$RESTORE_API_URL" node scripts/storage-files.mjs upload "$FROM/files"
  # Uploading with the secret key clears who sent each file, and people can only
  # delete files that are theirs. Put the senders back.
  sql --single-transaction \
    -c "create temp table o (bucket_id text, name text, owner_id text)" \
    -c "\\copy o from '$OWNERS' csv" \
    -c "update storage.objects s set owner_id = o.owner_id from o where s.bucket_id = o.bucket_id and s.name = o.name"
else
  echo "    This backup has no uploaded files."
fi
echo "Restored."
