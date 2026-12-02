#!/usr/bin/env bash
# Saves a copy of the live OneHome database to a file on THIS computer.
# Run it weekly (or before any big change). Nothing is uploaded anywhere.
#
# One-time setup:
#   1. Install the Supabase CLI:   npm i -g supabase   (or use "npx supabase")
#   2. Get the database password:  Supabase dashboard > Project Settings > Database
#   3. Run:  SUPABASE_DB_PASSWORD='your-password' ./scripts/backup-db.sh
#
# The backup holds names, emails and encrypted family content. Family
# content stays unreadable without the family's keys, but treat the file
# like a password: keep it on your own computer, not in a shared folder.
set -euo pipefail

PROJECT_REF="rdzxjiodeevqrmqdiblr"
OUT_DIR="${BACKUP_DIR:-$HOME/onehome-backups}"
STAMP="$(date +%Y-%m-%d_%H%M)"

: "${SUPABASE_DB_PASSWORD:?Set SUPABASE_DB_PASSWORD first (see the comments at the top)}"
mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR"

npx supabase link --project-ref "$PROJECT_REF" --password "$SUPABASE_DB_PASSWORD" >/dev/null
npx supabase db dump --password "$SUPABASE_DB_PASSWORD" -f "$OUT_DIR/schema_$STAMP.sql"
npx supabase db dump --password "$SUPABASE_DB_PASSWORD" --data-only -f "$OUT_DIR/data_$STAMP.sql"
chmod 600 "$OUT_DIR"/*_"$STAMP".sql

echo "Saved to $OUT_DIR:"
ls -l "$OUT_DIR"/*_"$STAMP".sql
# Keep the newest 8 of each kind.
for kind in schema data; do ls -1t "$OUT_DIR"/${kind}_*.sql | tail -n +9 | xargs -r rm --
done
