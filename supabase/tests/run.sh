#!/usr/bin/env bash
# Builds a copy of the database from nothing, applies every migration to it the
# way the live one gets them, then checks the app still works against it.
#
# Needs an empty Postgres (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE).
# It refuses anything that is not on this machine, so it can never be pointed
# at the live project by accident.
set -euo pipefail
cd "$(dirname "$0")/../.."

case "${PGHOST:-}" in
  localhost|127.0.0.1) ;;
  *) echo "PGHOST must be localhost. This is for throwaway databases only." >&2; exit 1 ;;
esac
sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

echo "== Reading the migrations"
node supabase/tests/check-migrations.mjs

echo "== Building the database as it was"
export PGOPTIONS='-c client_min_messages=error'
sql -f supabase/tests/supabase-stub.sql
sql -f supabase/schema.sql
sql -f supabase/tests/seed.sql

echo "== Applying the migrations"
${SUPABASE_CLI:-supabase} db push --yes --remote="postgresql://${PGUSER}:${PGPASSWORD:-x}@${PGHOST}:${PGPORT:-5432}/${PGDATABASE}?sslmode=disable"

echo "== Using it the way people do"
export PGOPTIONS='-c client_min_messages=notice'
sql -f supabase/tests/helpers.sql
for t in supabase/tests/*.test.sql; do
  echo "-- $(basename "$t" .test.sql)"
  # Each file is undone afterwards, so they cannot affect one another.
  { echo 'begin;'; cat "$t"; echo 'rollback;'; } | sql -o /dev/null 2>&1 | sed -E 's/^(psql:[^ ]+ )?NOTICE:  /   /' 
done

echo "== Comparing it with what the app asks for"
node supabase/tests/app-matches-database.mjs
echo "All good."
