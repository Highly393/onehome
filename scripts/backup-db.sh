#!/usr/bin/env bash
# Saves a copy of the live OneHome database and every uploaded file to a
# folder on THIS computer. Run it weekly (or before any big change). Nothing
# is uploaded anywhere. To put a backup back, see restore-db.sh.
#
# One-time setup:
#   1. Install Docker Desktop and open it (the database copy runs inside it).
#   2. Sign in:   ./scripts/supabase.sh login
#   3. Get the database password:  Supabase dashboard > Project Settings > Database
#   4. Get a secret key (for the uploaded files):
#      Supabase dashboard > Project Settings > API Keys > Secret keys
#   5. Run:  SUPABASE_DB_PASSWORD='...' SUPABASE_SECRET_KEY='...' ./scripts/backup-db.sh
#
# The secret key can read and change everything. Never commit it or share it.
#
# The backup holds names, emails and family content. Most content is
# encrypted, but anything not yet encrypted is readable, so treat the folder
# like a password: keep it on your own computer with disk encryption on.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077

PROJECT_REF="rdzxjiodeevqrmqdiblr"
OUT_DIR="${BACKUP_DIR:-$HOME/onehome-backups}"
DEST="$OUT_DIR/$(date +%Y-%m-%d_%H%M%S)"
KEEP=8

# The restore drill points these at a throwaway database instead.
API_URL="${BACKUP_API_URL:-https://$PROJECT_REF.supabase.co}"
if [ -n "${BACKUP_DB_URL:-}" ]; then
  TARGET=("--remote=$BACKUP_DB_URL")
else
  : "${SUPABASE_DB_PASSWORD:?Set SUPABASE_DB_PASSWORD first (see the comments at the top)}"
  TARGET=("--remote=$PROJECT_REF" --password "$SUPABASE_DB_PASSWORD")
fi

# Written to a .partial folder first, so a failed run never looks like a backup.
mkdir -p "$DEST.partial"
./scripts/supabase.sh db dump "${TARGET[@]}" -f "$DEST.partial/schema.sql"
./scripts/supabase.sh db dump "${TARGET[@]}" --data-only -f "$DEST.partial/data.sql"
grep -q 'INSERT INTO "auth"."users"' "$DEST.partial/data.sql" || {
  echo "The copy has no accounts in it, so something is wrong. Nothing was kept." >&2
  exit 1
}

if [ -n "${SUPABASE_SECRET_KEY:-}" ]; then
  STORAGE_URL="$API_URL" node scripts/storage-files.mjs download "$DEST.partial/files"
else
  echo "WARNING: SUPABASE_SECRET_KEY isn't set, so photos, voice messages and documents were NOT saved." >&2
fi
mv "$DEST.partial" "$DEST"
echo "Saved to $DEST"

# Keep the newest few; only ever touches folders this script named.
ls -1d "$OUT_DIR"/[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]_[0-9][0-9][0-9][0-9][0-9][0-9] | sort -r | tail -n +$((KEEP + 1)) |
  while IFS= read -r old; do rm -r -- "$old"; done
