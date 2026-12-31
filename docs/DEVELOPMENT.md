# Development notes

How each part of Bulsa works, where its code is, and the rules to keep when changing it. For an overview and setup, see the [README](../README.md).

## Features

- Home: a bank card (`src/components/safe-card.tsx`) that turns over on tap, with what is still to pay this month in front, utang and bills (`dueNow`; the next month with some once this one is done), and safe to spend a day on the back, with a tap-through breakdown, what to pay next, a + button at the bottom right for Spend, Money in and Transfer (`src/components/add-menu.tsx`), and dues by month against the salary and utang cap. Tapping a month there turns the safe-to-spend card into a projection of what is left at the end of it (`src/lib/projection.ts`): today's balance, plus the allowances still to come this month and the salary of each later month, minus every due up to then. Everyday spending isn't counted.
- Safe to spend a day (`src/lib/ahead.ts`): goes through every payday and due up to the last month with utang, and finds the payday the money is tightest before. The daily amount is what is left then, split over the days until it. If the money runs out even without spending, it says when and by how much. Later months count as the salary when one is set, split over the allowance days, so a schedule entered twice isn't more money. Without an allowance schedule it is what is left after the next 30 days of dues.
- Short-month plan (`shortPlan` in `src/lib/ahead.ts`, `src/components/short-plan.tsx`): type what you need a day, and it says how much extra money that takes and by when, one line per month. It is at the bottom of Home. It goes day by day through the same pays and dues as safe to spend. The amount stays on the device.
- Pay change (Profile): a new monthly pay from a later month on (`settings.next_salary_centavos`, `next_salary_from`). `set_pay_change` gives each fixed allowance its new amount by the same share (`allowances.next_amount_centavos`, `next_amount_from`), and paydays before that month keep the old one. `getSettings` returns the new salary once it starts.
- Payments (`/payments`, `src/components/payments-view.tsx`): utang, credit lines and bills in one list, soonest due first. The All, Utang and Bills filter only hides, and is kept in the address (`#utang`, `#bills`). Totals stay apart, so a bill never counts as debt. Credit limits, lenders, the loan finder and paid-off utang are under Utang; finished bills under Bills. The old `/utang` and `/bills` go there (`next.config.ts`, and `MOVED` in `sw.js` for offline). One utang and the debt-free plan are still under `/utang/`.
- Utang: loans and BNPL with generated installments (monthly, 15 or 30 days); mark paid from a wallet, undo, rename, delete.
- Late fee on an overdue due (`installments.late_fee_centavos`, `set_late_fee`): it is part of the due's `amount_centavos`, so totals, payments, the plan and safe to spend count it. It can be changed or removed until the due is paid.
- Debt-free plan (`/utang/plan`, `src/lib/plan.ts`): the date everything is paid if every due is paid on time, which utang to clear first (credit lines, then the smallest left), and what paying extra or passing a finished utang's payment to the next one changes. It only calculates; the amounts typed are kept on the device. No savings from paying early are counted, and neither is credit line interest.
- Find the best loan (on Payments, under Utang): ranks your lenders by fee for an amount, time to pay and purpose. It uses, in order, the total you copied from the app (kept on the device), your own latest loan there (from `paylater_purchases`: the merged monthly utang has no fee), then published rates in `src/lib/loan-terms.ts` (checked by hand, with sources and a date). Fees it can't know are marked, not guessed. Each option shows the heaviest month after borrowing, utang and bills together.
- Loan warning (`src/lib/borrow.ts`, `src/components/loan-check.tsx`): how low the wallets go and on which day with a new loan, next to the same without it. It counts the pay, dues and bills like safe to spend does, up to the loan's last month, and the money borrowed as already spent. It shows in Find the best loan, Add utang, Add loan and pay-later purchases. A loan that leaves the wallets short, or goes over the utang cap, needs "Add anyway". Without an allowance schedule only the cap is checked.
- Bills: subscriptions, rent, a motorcycle: monthly, every 3 months, any 1 to 12 months or 1 to 365 days, with or without an end. One by the day (`bills.interval_days`, like 15-day load) counts from the day it was paid, so buying early moves the next due date, and a late one is owed once however long it was skipped. Pay from a wallet or "Not from a wallet", change the amount per payment, undo the latest. Bills count in safe to spend, next dues, the auto allowance and the app's reminders, never in utang or the utang cap.
- Credit lines (GCredit, Maya Credit): limit, balance, minimum due; pay from a wallet; update from a new statement.
- Wallets: GoTyme, MariBank, GCash, RCBC, Cash or your own; set balances, rename, hide, delete. The dashboard shows the total and its trend, money in and out, the split by wallet or type, and a sheet per wallet. Trends are worked out backwards from logged activity (`src/lib/history.ts`); a balance only corrected by hand isn't activity, so it counts as if it was always there.
- Updating a balance (`src/components/balance-form.tsx`): when it went down, it asks what the difference was for and logs it as spending through `spend_down_to`, or only fixes the balance. It saves nothing if the balance moved after the page was opened.
- Every lender has one bill a month (`src/components/lender-account.tsx`, `src/lib/paylater.ts`). One utang per lender (`monthly_bills`) holds them, one installment per month. "Edit bills" corrects the amounts to match the app. What was bought or borrowed is in `paylater_purchases`; each one adds its share to the months it is paid over and can be taken out again while those months are unpaid.
  - SPayLater and TikTok PayLater: "Add purchase", or Paid from when logging spending (`add_paylater_purchase`). The spending has no wallet and is tied to the purchase by `purchase_id`, so no balance moves until a bill is paid.
  - Everyone else: "Add loan" (`add_loan`). The cash can go into a wallet, as income tied by `purchase_id`. In a month that already has a bill, the earlier due date wins.
  - Plans paid every 15 or 30 days stay on their own, one utang each.
- Activity: spending, income and transfers between wallets, with this month's totals; delete reverses the balance change, and undoes the latest payment on a credit line.
- Search in Activity (`/activity?q=`, `src/lib/search.ts`): looks through every entry's line, note, lender, wallet, amount and date. Every word has to match. A number means that many pesos, or a whole number in the note or date.
- Where the money goes (`/activity/spending`, `src/lib/spending.ts`): spending per category for this month and the 5 before it, with the entries in each. A monthly limit per category (`settings.category_limits`, centavos by category name) shows what is left or over, there and in the message after logging spending. A bill can have a category (`bills.spend_as`, copied to each payment in `transactions.spend_as`): then its payments are spending there, like load under Load & internet. Utang and other bill payments are shown apart, because a pay-later purchase already counts as spending on the day it was bought.
- Allowance: one schedule for a pay that comes twice a month (15th and last day), once, or on any days (`src/components/pay-days.tsx`), with a Received button; tapping the amount receives a different one for that payday only, and a payday before its date asks first, so a second tap cannot add the next pay; Undo in the message takes it back (`src/components/receive-amount.tsx`); savings buffer. Only dates that fit the days can be picked as the next one. The amount is what each payday pays.
- Combine pay (`combine_allowances`): schedules with the same wallet and amount that look like one pay twice a month can be combined after a tap. It is not offered when it would bring back a payday that was already received.
- What each pay covers (`src/lib/pay-jobs.ts`), on Allowance: choose which pay is for utang, each bill and food (`settings.pay_jobs`), and each payday shows what it has to pay and what is left. A pay lasts until the next one of the same day. What isn't chosen is covered by the last pay before it is due.
- Pay schedule warnings (`src/lib/pay-check.ts`), on Home and Allowance: a next date that isn't one of the schedule's days, with a button for each way to fix it, and two schedules on the same day, which can be marked as different pays (kept on the device). The forms refuse a date that doesn't fit the days.

- Email reminders (off until turned on in Profile, `src/lib/reminder.ts`): one email around 9 AM Manila time, 3 days before something is due, on the day, the day after, then weekly while it is late. `vercel.json` opens `/api/reminders` daily. It needs two variables in Vercel, Production only: `CRON_SECRET` (the key `20261228020000_email_reminders.sql` prints; the database checks it, so the service role key isn't needed) and `GMAIL_APP_PASSWORD` (an app password of the Gmail account the emails are sent from). At most one email a day per person.
- Weekly backup (off until turned on in Profile, `src/lib/backup.ts`): the same daily run also emails the Download my data file to anyone whose last one was 7 or more days ago (`settings.backup_sent_on`). The file is checked with `readBackup` before it is sent, and a failed one is due again the next day. Sent emails, files included, stay in that Gmail account's Sent folder.
- When emails stop (`src/lib/email-status.ts`): the daily run signs in to Gmail even with nothing to send, and notes the result (`note_email_check`, `note_email`; tables in the `private` schema). Home reads it with `email_status` and warns when Gmail refused the app password, couldn't be reached, no run finished since yesterday, or an email to you failed. After fixing it, the warning goes with the next run at 9 AM.
- Profile: name, monthly salary, utang cap % and savings %. The cap warns before new utang goes over it (0% is no cap), and "Auto" allowances get salary − this month's dues and bills − savings, split per payout.
- Available credit/loan: set each lender's limit; available = limit − what you owe that lender.
- Pickers and add/edit forms open in a dialog (`src/components/modal.tsx`). Only Escape, the X, a pick or a finished save closes one; a click outside does nothing. The lender picker hides lenders you still owe, behind one tap.
- Bank, e-wallet and lender logos, matched by name (`src/lib/brands.ts`, files in `public/brands/`). Unknown names show initials.
- Paid back so far: how much of all loans and installments is paid, with confetti when one is finished.
- Light / Dark / Auto theme, saved per device.
- Fill from screenshot: utang, credit line, spending and wallet forms read a screenshot with AI (Vercel AI Gateway, on its $5 monthly free credit). The free credit covers only some models: the ones used, and what a replacement needs, are in `src/lib/image-reader.ts`; override with `BULSA_EXTRACT_MODEL` (comma-separated, tried in order). Requests go only to providers that don't train on them. On Vercel it authenticates with the project's OIDC token; locally set `AI_GATEWAY_API_KEY`. At most 20 a day per account and 200 a day for all accounts together, counted in `private.ai_fills` by `use_ai_fill`. To change the limits, change them there and the message in `src/app/api/extract/route.ts`.

- Download my data (Profile): one JSON file with every entry (`/api/export`). A new table goes in `src/lib/export.ts`, `take_backup` and `import_data` (let a backup without it through).
- Import my data (Profile): replaces everything with a downloaded file, never merges. The file is checked first (`readBackup`), the current data is downloaded, then `import_data` deletes and inserts in one transaction, so a failure changes nothing. In another account the rows get new ids. Done in Chrome on phones: the Android app can't save files.
- Create an account with an email and password on the sign-in page; an emailed link confirms it. Each account sees only its own data.
- Delete my account (Profile): type your email to confirm. `delete_account` removes the login and every row in one transaction. A new table goes with it when its `user_id` references `auth.users` with `on delete cascade`.
- Password sign-in: set or change it in Profile. The emailed link still works.

## Phone and computer

One set of pages. Below 1024px wide (Tailwind `lg`) it is the phone layout and Android app: one column over a bottom bar. From `lg` the bar becomes a sidebar and pages use columns, all through `lg:`/`xl:` classes, so a change to one doesn't move the other.

- Column wrappers are `contents lg:grid`: on phones their children sit in the page's own grid, in source order.
- A page's main buttons go in `<PageActions>`: rows on phones, top right on a computer. Home and Payments have a round + button at the bottom right instead (`PlusMenu` in `src/components/add-menu.tsx`).

## Swiping (phone layout)

- `SwipeCard` (`src/components/swipe-card.tsx`): right shows Edit and Delete, left shows one more thing: past payments (bills), Pay (utang, credit lines), Money in and Spend (wallets), Repeat (activity), Skip (allowance). Each button opens a dialog, so a swipe alone changes nothing. Tab and screen readers reach the buttons without swiping, and tapping a card opens its details.
- `MonthPager`: Home's Pay next moves between months, with arrows that do the same. Past months show what was paid.
- `useSwipe` (`src/lib/swipe.ts`) leaves up-and-down drags to the browser and ignores drags that start at the screen's edge, where the phone's back gesture is.

## Offline and refresh

- `public/sw.js` keeps a read-only copy of the main screens and each utang. Online, every page still comes from the network; the copy is used only when the network fails or takes over 4 seconds. That includes tapping a tab with signal but no load: the tab's data request is given up after 4 seconds, and for the next 30 seconds (or until something gets through) saved screens open right away. Each screen is saved when it opens; all of them are renewed when the app opens (at most every 5 minutes) and after every change. Never rename its two caches: a new `sw.js` must keep the copies people already have.
- `src/lib/connection.ts` knows if the phone is offline and when the numbers on screen were loaded. `ActionForm` disables itself offline, so nothing can be entered and lost, unless it has `keep`.
- Log spending and Log income work offline (`src/lib/waiting.ts`). What was typed waits in localStorage with its request id and shows on every screen (`waiting-entries.tsx`). It is sent to `/api/waiting` once there is a connection, only to the account it was typed in, and sending it twice saves it once. The same happens when a save gets no answer in 10 seconds. An entry Bulsa refuses stays, with the reason, until it is deleted. Signing out keeps them: they are the only copy. Pay-later buys, transfers and everything else need internet.
- Every page renders `<LoadedAt>` after its data. A page without it (an error page, say) is never saved. New pages need it, plus an entry in `MAIN` and `PAGE` in `sw.js`.
- The loan finder works offline from the saved copy, because it saves nothing to the server (`worksOffline` on `FormDialog`).
- The short-month plan works offline too: it only calculates.
- The copies are deleted on sign-out and on the sign-in page.
- Pull down at the top of a page to load new numbers. They also reload by themselves when Bulsa is reopened after 5 minutes or on another day.

## Android app (`android/`)

A small native app that opens the live site full screen. Tapping the emailed link opens a browser page whose "Open Bulsa" button finishes sign-in in the app; "Paste sign-in link" (or sharing the link to Bulsa) also works. It adds screenshot upload, an offline page for when nothing is saved yet, a back button that closes dialogs first, and a 9 AM Manila reminder for dues that are late or due within 3 days. Reminders use the list from the last time the app was open.

App lock (from 1.4, turned on in Profile) asks for the phone's own fingerprint or PIN when the app opens and after a minute away. It uses Android's confirm screen, so Bulsa never sees either. The page talks to it through `BulsaApp.lockState()` and `setLock()`. If the phone's screen lock is removed, the app opens without asking.

Build with `android/build.sh` (JDK 17+, Android SDK platform 35 and build-tools 35.0.0). It uses no Gradle and no libraries. Raise `VERSION_CODE` for each release and sign with the same keystore, which is kept outside this repo; a different key means uninstalling first. Keep a second copy of the keystore and its password: Android has no way to replace them.

## Logo

The pocket b with a coin. `src/components/logo.tsx` draws it in the app, colored by the theme. The icon files are in `public/`, `src/app/favicon.ico`, `src/app/opengraph-image.png` and `android/res/drawable/`. Gold (`--coin`) is only for the coin.

## Tests

GitHub runs all of these, plus lint and a build, on every pull request and on `main` (`.github/workflows/checks.yml`). It uses a throwaway Postgres and no secrets.

- `npm test`: money, date, budget and error-message helpers, and that every screen is saved for offline use.
- `android/test.sh`: the Android app's link, reminder and lock checks. `android/build.sh` runs it before it builds.
- `PGURL=postgres://... npm run test:db`: applies the migration to a throwaway local Postgres and checks installments, payments, allowance dates, transfers, credit lines, bills and RLS isolation.

## Rules

- Money is integer centavos (`bigint`), shown as ₱1,234.50.
- Due dates are `date`, computed in Asia/Manila.
- Every table has `user_id` + RLS, and nothing is granted to people who aren't signed in. `npm run test:db` fails if a new table misses this. Only the publishable key is used; never the service role key.
- A retry never saves twice: `ActionForm` sends a `request_id`, kept while the same values are sent again after a failure. New functions that add something take `p_request_id` (`start_request` in `20261224000000_safer_saves.sql`); plain inserts use it as the row's id.
- Forms that move a date send the one that was on screen, and nothing changes if it has moved since.
- Paying, undoing and receiving allowance run as Postgres functions (`security invoker`) so balance and history update together.
