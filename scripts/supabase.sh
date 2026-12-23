#!/usr/bin/env bash
# The Supabase CLI at one fixed version, so a new release can't change what
# the tests and backups do. Raise the number here on purpose.
exec npx --yes supabase@3.8.0 "$@"
