#!/usr/bin/env bash
# Runs the migration + flow checks against a local Postgres.
# Usage: PGURL=postgres://postgres@localhost:5432/postgres npm run test:db
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${PGURL:?set PGURL to a throwaway Postgres database}"
psql "$PGURL" -q -c "drop database if exists bulsa_test" -c "create database bulsa_test"
# The *_before.sql files put old rows in just before the migration that carries them over.
files=()
for m in supabase/migrations/*.sql; do
  [[ $m == *_paylater_bills.sql ]] && files+=(-f supabase/tests/paylater_before.sql)
  [[ $m == *_loan_bills.sql ]] && files+=(-f supabase/tests/loans_before.sql)
  files+=(-f "$m")
  # Running it twice must change nothing.
  [[ $m == *_loan_bills.sql || $m == *_safer_saves.sql || $m == *_import_data.sql || $m == *_delete_account.sql || $m == *_category_limits.sql || $m == *_late_fees.sql || $m == *_email_reminders.sql || $m == *_day_bills.sql || $m == *_pay_change.sql || $m == *_balance_spending.sql || $m == *_weekly_backup.sql || $m == *_email_status.sql || $m == *_combine_pay.sql || $m == *_pay_jobs.sql ]] && files+=(-f "$m")
done
psql "$PGURL" -q -v ON_ERROR_STOP=1 -c '\c bulsa_test' -f supabase/tests/shim.sql "${files[@]}" -f supabase/tests/flows.sql | grep "ALL CHECKS PASSED"
