<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
  <img src="docs/images/logo-light.svg" alt="Bulsa" height="72">
</picture>

**Know what is safe to spend, and what to pay next.**

A personal finance app for the Philippines that keeps loans, pay-later bills and wallet balances in one place.

[![Checks](https://github.com/Ahyan3/bulsa/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/Ahyan3/bulsa/actions/workflows/checks.yml)

[Open the app](https://bulsa-six.vercel.app) · [Features](#features) · [Getting started](#getting-started) · [Development notes](docs/DEVELOPMENT.md)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.png">
  <img src="docs/images/home-light.png" alt="Bulsa's Home page on a computer: this month's utang, the next payment, wallet balances and the next allowance">
</picture>

<p align="center"><sub>All screenshots use sample data.</sub></p>

## About

*Bulsa* is Filipino for "pocket", and *utang* means debt. When loans, buy-now-pay-later plans, e-wallets and bank accounts each live in their own app, it is hard to see how much of your money is already spoken for. Bulsa puts them side by side and works out a daily amount you can spend without missing a due date.

Entries are typed in by hand or read from a screenshot. Bulsa never logs in to a bank, e-wallet or lender.

## Features

**Plan**

- **Safe to spend a day:** looks ahead through every payday and due date to the point where money is tightest.
- **Debt-free plan:** the date everything is paid, which utang to clear first, and what paying extra changes.
- **What each pay covers:** assigns utang, bills and food to a payday, and shows what is left of each.
- **Loan check:** compares lenders by cost, and warns when a new loan would leave the wallets short.

**Track**

- **Payments:** utang and bills in one list, soonest due first, with separate totals.
- **Utang:** loans, pay-later purchases and credit lines, with due dates, late fees and available credit.
- **Bills:** subscriptions, rent and prepaid load, repeating by the month or by the day.
- **Wallets:** balances, trends, and money in and out for e-wallets, banks and cash.
- **Activity:** search across every entry, and spending by category with monthly limits.

**Everyday use**

- **Works offline:** saved screens stay readable, and spending or income logged offline is sent later.
- **Fill from a screenshot:** reads amounts and dates from an image with AI.
- **Reminders and backups:** optional emails before a due date, and a weekly copy of your data.
- **Your data stays yours:** export, import, or delete the whole account from Profile.

<table>
  <tr>
    <td><img src="docs/images/phone-home.png" alt="Home on a phone"></td>
    <td><img src="docs/images/phone-plan.png" alt="Debt-free plan on a phone"></td>
    <td><img src="docs/images/phone-spending.png" alt="Spending by category on a phone"></td>
    <td><img src="docs/images/phone-allowance.png" alt="What each pay covers on a phone"></td>
  </tr>
  <tr>
    <td align="center">Home</td>
    <td align="center">Debt-free plan</td>
    <td align="center">Spending by category</td>
    <td align="center">What each pay covers</td>
  </tr>
</table>

## Built with

| Part | Technology |
| --- | --- |
| Web app | [Next.js](https://nextjs.org) (App Router), React, TypeScript |
| Styling | Tailwind CSS, with components in the style of shadcn/ui |
| Database and sign-in | [Supabase](https://supabase.com): Postgres, Auth and Row Level Security |
| Hosting and daily job | [Vercel](https://vercel.com) |
| Screenshot reading | Vercel AI Gateway |
| Android app | Java and the plain Android SDK, with no libraries |

## Getting started

You need Node.js 22.18 or later and a Supabase project.

1. Clone the repository and install its packages.

   ```bash
   git clone https://github.com/Ahyan3/bulsa.git
   cd bulsa
   npm install
   ```

2. Create `.env.local` with your Supabase project's address and publishable key.

   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   ```

3. Apply the files in `supabase/migrations/` to the project, in name order.

4. In Supabase, under **Auth > URL Configuration**, set the Site URL to your deployed address. Add `http://localhost:3000/auth/callback` and `<your address>/auth/callback` to the Redirect URLs.

5. Under **Auth > Sign In / Providers**, keep **Confirm email** on. **Allow new users to sign up** decides whether people can create an account.

6. Start the app, then open <http://localhost:3000>.

   ```bash
   npm run dev
   ```

### Optional settings

| Variable | What it is for |
| --- | --- |
| `AI_GATEWAY_API_KEY` | Reading screenshots when running locally. On Vercel, the project's own token is used. |
| `BULSA_EXTRACT_MODEL` | Different AI models for reading screenshots, separated by commas and tried in order. |
| `CRON_SECRET` | Lets the daily job send reminders and backups. The email reminders migration prints it. |
| `GMAIL_APP_PASSWORD` | The app password of the Gmail account the emails are sent from. The address is set in `src/app/api/reminders/route.ts`. |

Keep these out of the repository. `CRON_SECRET` and `GMAIL_APP_PASSWORD` belong in Vercel's Production environment only.

## Testing

| Command | What it checks |
| --- | --- |
| `npm test` | Money, dates, budgets, planning and offline logic |
| `npm run lint` | Code style |
| `npm run build` | Types and the production build |
| `PGURL=postgres://... npm run test:db` | Migrations, payments and data isolation, on a throwaway Postgres |
| `android/test.sh` | The Android app's link, reminder and lock logic |

GitHub Actions runs all of them on every pull request and on `main`. The database test drops and recreates a database named `bulsa_test`, so never point it at a real server.

## Project structure

```text
src/app/          Pages, server actions and API routes
src/components/   Interface components
src/lib/          Money, date and planning logic, with its tests
supabase/         Database migrations and tests
android/          Android app, which opens the live site
public/           Icons, brand logos and the offline service worker
docs/             Development notes and images
```

## Android app

A small native app opens the live site full screen and adds due-date notifications and an optional lock with the phone's fingerprint or PIN. Building and signing it is covered in the [development notes](docs/DEVELOPMENT.md#android-app-android).

## Security and privacy

- Every table has Row Level Security, so each account can only reach its own rows.
- The app uses Supabase's publishable key only, never the service role key.
- Amounts are stored as whole centavos, never as decimals, so totals don't drift.
- Payments and balances change together inside database functions, and a retried save is never counted twice.

## License

This is a personal project. The source is public to read, but no license is granted to reuse it. Bank, e-wallet and lender logos belong to their owners, and Bulsa is not affiliated with them.
