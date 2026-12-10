# Bulsa

Personal utang + allowance tracker (PHP, Asia/Manila). Next.js App Router on Vercel, Supabase Postgres + Auth + RLS, Tailwind + shadcn-style UI.

## Setup

1. Copy `.env.example` to `.env.local` and fill in the Supabase URL and publishable key.
2. Apply `supabase/migrations/*.sql` to the Supabase project.
3. In Supabase Auth > URL Configuration, set Site URL to the deployed URL and add `<url>/auth/callback` (and `http://localhost:3000/auth/callback`) to Redirect URLs.
4. `npm install && npm run dev`.

## Features

- Dashboard: safe to spend until next allowance, total balance, utang left, next dues, quick "log spending".
- Utang: loans and BNPL with generated installments (monthly, 15 or 30 days); mark paid from a wallet, undo, rename, delete.
- Credit lines (GCredit, Maya Credit): limit, balance, minimum due; pay from a wallet; update from a new statement.
- Wallets: GoTyme, MariBank, GCash, RCBC, Cash or your own; set balances, rename, hide, delete.
- Activity: spending, income and transfers between wallets, with this month's totals; delete reverses the balance change.
- Allowance: schedule by days of month (e.g. 15, 30) with a Received button; savings buffer.

## Tests

- `npm test`: money and date helpers.
- `PGURL=postgres://... npm run test:db`: applies the migration to a throwaway local Postgres and checks installments, payments, allowance dates, transfers, credit lines and RLS isolation.

## Rules

- Money is integer centavos (`bigint`), shown as ₱1,234.50.
- Due dates are `date`, computed in Asia/Manila.
- Every table has `user_id` + RLS. Only the publishable key is used; never the service role key.
- Paying, undoing and receiving allowance run as Postgres functions (`security invoker`) so balance and history update together.
