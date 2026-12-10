# Bulsa

Personal utang + allowance tracker (PHP, Asia/Manila). Next.js App Router on Vercel, Supabase Postgres + Auth + RLS, Tailwind + shadcn-style UI.

## Setup

1. Copy `.env.example` to `.env.local` and fill in the Supabase URL and publishable key.
2. Apply `supabase/migrations/*.sql` to the Supabase project.
3. In Supabase Auth > URL Configuration, set Site URL to the deployed URL and add `<url>/auth/callback` (and `http://localhost:3000/auth/callback`) to Redirect URLs.
4. `npm install && npm run dev`.

## Rules

- Money is integer centavos (`bigint`), shown as ₱1,234.50.
- Due dates are `date`, computed in Asia/Manila.
- Every table has `user_id` + RLS. Only the publishable key is used; never the service role key.
- Paying, undoing and receiving allowance run as Postgres functions (`security invoker`) so balance and history update together.
