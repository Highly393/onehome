#!/usr/bin/env bash
# Checks that everything families rely on is answering. Read-only.
# Each check gets three tries, 20 seconds apart, so a blip doesn't alert.
set -uo pipefail

SUPABASE_URL="$(node -p "require('./app.json').expo.extra.supabaseUrl")"
SUPABASE_KEY="$(node -p "require('./app.json').expo.extra.supabasePublishableKey")" # public by design
failed=0

# check <name> <text the reply must contain> <curl arguments...>
check() {
  local name="$1" want="$2" body; shift 2
  for try in 1 2 3; do
    body="$(curl -sS --max-time 20 "$@" 2>&1)"
    if grep -qE -- "$want" <<<"$body"; then echo "ok    $name"; return; fi
    [ "$try" -lt 3 ] && sleep 20
  done
  echo "::error::$name is not answering properly. Last reply: $(head -c 300 <<<"$body" | tr '\n' ' ')"
  failed=1
}

check 'Website' '<title>[^<]*OneHome' https://onehome-website.vercel.app/
# Search engines need both of these to find the website.
check 'Website robots.txt' '^Sitemap: https://' https://onehome-website.vercel.app/robots.txt
check 'Website sitemap' '<loc>https://onehome-website' https://onehome-website.vercel.app/sitemap.xml
check 'Web app' '/_expo/static/js/web/' https://onehome-family.vercel.app/
check 'Sign-in service' '"GoTrue"' -H "apikey: $SUPABASE_KEY" "$SUPABASE_URL/auth/v1/health"
# Signed-out visitors may not read households. A refusal from Postgres itself
# (42501) proves both that the database is up and that the door is shut.
check 'Database' '"42501"' -H "apikey: $SUPABASE_KEY" "$SUPABASE_URL/rest/v1/households?select=id&limit=1"

exit "$failed"
