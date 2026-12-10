#!/usr/bin/env bash
# Runs the migration + flow checks against a local Postgres.
# Usage: PGURL=postgres://postgres@localhost:5432/postgres npm run test:db
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${PGURL:?set PGURL to a throwaway Postgres database}"
psql "$PGURL" -q -c "drop database if exists bulsa_test" -c "create database bulsa_test"
psql "$PGURL" -q -v ON_ERROR_STOP=1 -c '\c bulsa_test' -f supabase/tests/shim.sql $(ls supabase/migrations/*.sql | sed 's/^/-f /') -f supabase/tests/flows.sql | grep "ALL CHECKS PASSED"
