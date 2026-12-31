"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { dbErrorText, FormError, must, passwordErrorText } from "@/lib/errors";
import { formatPeso, parsePeso } from "@/lib/money";
import { DEFAULT_LENDERS, EXPENSE_CATEGORIES, FIX_ONLY, type Frequency, type ReceivedPay, type ToastMessage } from "@/lib/types";
import { WALLET_CHOICES } from "@/lib/brands";
import { getActiveBills, getCategoryLimits, getOutlook, getSettings, getSpending, getUpcomingDues, payoutsPerMonth } from "@/lib/data";
import { amountOn } from "@/lib/ahead";
import { checkLoan, lowText } from "@/lib/borrow";
import { monthLabel, suggestedAllowance, utangCap } from "@/lib/budget";
import { billDueDay, billsInMonth } from "@/lib/bills";
import { planInstallments } from "@/lib/schedule";
import { isPayLater, LATER_PREFIX } from "@/lib/paylater";
import { daysText, formatDate, manilaToday, nextPayday } from "@/lib/dates";
import { dayOf, fitting, isOff, payProblems } from "@/lib/pay-check";
import { readJobs } from "@/lib/pay-jobs";
import { limitState, spendByMonth, type Limits } from "@/lib/spending";
import { plural } from "@/lib/utils";

export type ActionState = { error?: string; ok?: number; toast?: ToastMessage } | undefined;

// Runs an action and turns thrown errors into a message the form can show.
async function run(fn: () => Promise<ToastMessage | void>): Promise<ActionState> {
  try {
    const toast = await fn();
    return { ok: Date.now(), ...(toast ? { toast } : {}) };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof FormError) return { error: e.message };
    console.error("action failed", e);
    return { error: "Something went wrong. Try again." };
  }
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function str(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}
function money(fd: FormData, key: string, label: string, allowNegative = false) {
  const v = parsePeso(str(fd, key));
  if (v == null || (!allowNegative && v < 0)) throw new FormError(`${label}: enter an amount like 1,234.50`);
  return v;
}
function date(fd: FormData, key: string, label: string) {
  const v = str(fd, key);
  if (!DATE_RE.test(v)) throw new FormError(`${label}: pick a date`);
  return v;
}
function check(error: { message: string; code?: string } | null) {
  if (error) {
    console.error("save failed", error.code, error.message);
    throw new FormError(dbErrorText(error));
  }
}
/** Same id when the form is sent again after a dropped connection, so the database can tell. */
function requestId(fd: FormData) {
  const id = str(fd, "request_id");
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : crypto.randomUUID();
}
/** For a new row whose id is the request's: when that id is already there, the first try did save. */
function checkNew(error: { message: string; code?: string } | null) {
  if (error?.code === "23505" && error.message.includes('_pkey"')) return;
  check(error);
}
function refresh() {
  revalidatePath("/", "layout");
}

/* Wallets ------------------------------------------------------------ */

export async function addUsualWallets(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const ticked = new Set(fd.getAll("wallet"));
    const rows = WALLET_CHOICES.filter((w) => ticked.has(w.name)).map(({ name, type }) => ({ name, type }));
    if (!rows.length) throw new FormError("Tick at least one wallet");
    const supabase = await createClient();
    const have = new Set((must(await supabase.from("wallets").select("name")) ?? []).map((w) => w.name));
    const missing = rows.filter((w) => !have.has(w.name));
    if (missing.length) check((await supabase.from("wallets").insert(missing)).error);
    refresh();
    return { text: `${plural(rows.length, "wallet")} added`, detail: "Now set how much is in each one." };
  });
}

export async function addWallet(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const name = str(fd, "name");
    const type = str(fd, "type");
    if (!name) throw new FormError("Wallet name is required");
    const balance = money(fd, "balance", "Balance", true);
    const supabase = await createClient();
    checkNew((await supabase.from("wallets").insert({ id: requestId(fd), name, type, balance_centavos: balance })).error);
    refresh();
  });
}

export async function setWalletBalance(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = str(fd, "id");
    const balance = money(fd, "balance", "Balance", true);
    const supabase = await createClient();
    // Copies of the page from before this was asked don't send `was`.
    const was = str(fd, "was") ? Number(str(fd, "was")) : balance;
    if (!Number.isSafeInteger(was)) throw new FormError("Refresh the page, then update it again.");
    const what = str(fd, "what_for");
    if (balance >= was || what === FIX_ONLY) {
      check((await supabase.from("wallets").update({ balance_centavos: balance }).eq("id", id)).error);
      return refresh();
    }
    if (!EXPENSE_CATEGORIES.some((c) => c.name === what)) throw new FormError(`Pick what the ${formatPeso(was - balance)} was for`);
    const { error } = await supabase.rpc("spend_down_to", {
      p_request_id: requestId(fd),
      p_wallet_id: id,
      p_was: was,
      p_balance: balance,
      p_category: what,
      p_note: str(fd, "note"),
    });
    // When the balance moved since the page was opened, this also brings the new one to the screen.
    refresh();
    check(error);
    return { text: `${formatPeso(was - balance)} logged as ${what}`, detail: await limitText(supabase, what, manilaToday()) };
  });
}

export async function setWalletArchived(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = str(fd, "id");
    const archived = str(fd, "archived") === "true";
    const supabase = await createClient();
    check((await supabase.from("wallets").update({ archived }).eq("id", id)).error);
    refresh();
  });
}

/* Lenders & utang ---------------------------------------------------- */

export async function addDefaultLenders(): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    const have = new Set((must(await supabase.from("lenders").select("name")) ?? []).map((l) => l.name));
    const missing = DEFAULT_LENDERS.filter((l) => !have.has(l.name));
    if (missing.length) check((await supabase.from("lenders").insert(missing)).error);
    refresh();
  });
}

export async function addLender(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const name = str(fd, "name");
    const kind = str(fd, "kind");
    if (!name) throw new FormError("Lender name is required");
    const supabase = await createClient();
    checkNew((await supabase.from("lenders").insert({ id: requestId(fd), name, kind })).error);
    refresh();
  });
}

/** Stops if a loan would leave the wallets short or go over the utang cap, unless "Add anyway" is ticked. */
async function confirmLoan(supabase: Supabase, fd: FormData, planned: { due_date: string; amount_centavos: number }[]) {
  if (str(fd, "over_cap_ok") === "on") return;
  const [settings, outlook] = await Promise.all([getSettings(supabase), getOutlook(supabase)]);
  const cap = utangCap(settings);
  const { impact, short, overCap } = checkLoan(outlook, planned.map((p) => ({ date: p.due_date, amount: p.amount_centavos })), cap, manilaToday());
  if (!short && !overCap) return;
  // The form shows the same warning with its box. If its numbers were old, this renews them.
  refresh();
  throw new FormError(
    short && impact
      ? `${lowText(impact.after, true)} Tick "Add anyway" to save it.`
      : `This puts your utang in ${monthLabel(overCap!.month)} at ${formatPeso(overCap!.total)}, over your cap of ${formatPeso(cap)} (${settings.utang_cap_percent}% of salary). Tick "Add anyway" to save it.`,
  );
}

export async function createUtang(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const lenderId = str(fd, "lender_id");
    const title = str(fd, "title");
    if (!lenderId) throw new FormError("Pick a lender");
    if (!title) throw new FormError("Give the utang a name, like 'Phone case order'");
    const principal = money(fd, "principal", "Amount borrowed");
    const total = money(fd, "total", "Total to pay");
    if (total <= 0) throw new FormError("Total to pay must be more than ₱0");
    if (total < principal) throw new FormError("Total to pay can't be less than the amount borrowed");
    const count = Number(str(fd, "count"));
    if (!Number.isInteger(count) || count < 1 || count > 120) throw new FormError("Installments: 1 to 120");
    const frequency = str(fd, "frequency");
    const start = date(fd, "start_date", "Start date");
    const firstDue = date(fd, "first_due_date", "First due date");

    const supabase = await createClient();

    await confirmLoan(supabase, fd, planInstallments(total, count, frequency as Frequency, firstDue));

    // One bill a month per lender, so a monthly plan goes on top of the bills already there. Plans paid every
    // 15 or 30 days stay on their own.
    const lender = must(await supabase.from("lenders").select("name").eq("id", lenderId).maybeSingle());
    if (lender && isPayLater(lender.name) && frequency !== "monthly") throw new FormError(`${lender.name} is paid monthly. Pick "Month" under Pay every.`);
    if (frequency === "monthly") {
      if (principal <= 0) throw new FormError("Amount borrowed must be more than ₱0");
      const added = await supabase.rpc("add_loan", {
        p_lender_id: lenderId,
        p_title: title,
        p_amount: principal,
        p_total: total,
        p_months: count,
        p_borrowed_on: start,
        p_first_due: firstDue,
        p_wallet_id: null,
        p_request_id: requestId(fd),
      });
      check(added.error);
      refresh();
      redirect(`/utang/${added.data}`);
    }

    const { data, error } = await supabase.rpc("create_utang", {
      p_lender_id: lenderId,
      p_title: title,
      p_principal: principal,
      p_total: total,
      p_count: count,
      p_frequency: frequency,
      p_start_date: start,
      p_first_due: firstDue,
      p_request_id: requestId(fd),
    });
    check(error);
    refresh();
    redirect(`/utang/${data}`);
  });
}

export async function deleteUtang(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = str(fd, "id");
    const supabase = await createClient();
    check((await supabase.from("utangs").delete().eq("id", id)).error);
    refresh();
    redirect("/payments#utang");
  });
}

/** How far along the utang is after a payment. The payment is already saved, so a failed read only means a plainer message. */
async function paidToast(supabase: Awaited<ReturnType<typeof createClient>>, installmentId: string): Promise<ToastMessage | undefined> {
  const { data } = await supabase
    .from("installments")
    .select("amount_centavos,utang:utangs(title,installments(amount_centavos,status))")
    .eq("id", installmentId)
    .maybeSingle();
  const row = data as unknown as {
    amount_centavos: number;
    utang: { title: string; installments: { amount_centavos: number; status: string }[] } | null;
  } | null;
  if (!row?.utang) return undefined;
  const { title, installments } = row.utang;
  const unpaid = installments.filter((i) => i.status !== "paid");
  if (!unpaid.length) return { text: `${title} is fully paid!`, detail: "One less utang to think about.", party: true };
  const left = unpaid.reduce((s, i) => s + i.amount_centavos, 0);
  return {
    text: `Paid ${formatPeso(row.amount_centavos)} for ${title}`,
    detail: `${installments.length - unpaid.length} of ${installments.length} paid · ${formatPeso(left)} to go`,
  };
}

export async function payInstallment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = str(fd, "installment_id");
    const walletId = str(fd, "wallet_id");
    if (!walletId) throw new FormError("Pick the wallet you paid from");
    const supabase = await createClient();
    check((await supabase.rpc("pay_installment", { p_installment_id: id, p_wallet_id: walletId })).error);
    refresh();
    return paidToast(supabase, id);
  });
}

export async function unpayInstallment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = str(fd, "installment_id");
    const supabase = await createClient();
    check((await supabase.rpc("unpay_installment", { p_installment_id: id })).error);
    refresh();
  });
}

export async function setLateFee(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const fee = money(fd, "late_fee", "Late fee");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("set_late_fee", { p_installment_id: str(fd, "installment_id"), p_fee: fee });
    check(error);
    refresh();
    return { text: fee ? `Late fee of ${formatPeso(fee)} saved` : "Late fee removed", detail: `This due is now ${formatPeso(Number(data))}` };
  });
}

/* Allowance & settings ----------------------------------------------- */

function allowanceFields(fd: FormData) {
  const walletId = str(fd, "wallet_id");
  if (!walletId) throw new FormError("Pick the wallet it goes into");
  const amount = money(fd, "amount", "Amount");
  if (amount <= 0) throw new FormError("Amount must be more than ₱0");
  const days = str(fd, "days")
    .split(/[,\s]+/)
    .filter(Boolean)
    .map(Number);
  if (!days.length || days.some((d) => !Number.isInteger(d) || d < 1 || d > 31))
    throw new FormError("Days: numbers 1 to 31, like 15, 30");
  const next = date(fd, "next_date", "Next allowance date");
  if (isOff(next, days))
    throw new FormError(`Next date: ${formatDate(next)} isn't one of your pay days (${daysText(days)}). Pick ${formatDate(fitting(next, days), true)}.`);
  return {
    wallet_id: walletId,
    name: str(fd, "name") || "Allowance",
    amount_centavos: amount,
    schedule_days: [...new Set(days)].sort((a, b) => a - b),
    next_date: next,
  };
}

/** One tap on a warning about a schedule whose next date doesn't fit its days: change the days, or move the date. */
export async function fixPayday(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = str(fd, "id");
    const from = date(fd, "next_date", "Next allowance date");
    const supabase = await createClient();
    const a = must(await supabase.from("allowances").select("name,schedule_days").eq("id", id).maybeSingle());
    if (!a) throw new FormError("This schedule is gone. Refresh the page.");
    const fix = str(fd, "fix");
    const change =
      fix === "days"
        ? { schedule_days: [dayOf(from)] }
        : fix === "both"
          ? { schedule_days: [...new Set([...a.schedule_days, dayOf(from)])].sort((x, y) => x - y) }
          : { next_date: fitting(from, a.schedule_days) };
    const saved = must(await supabase.from("allowances").update(change).eq("id", id).eq("next_date", from).select("schedule_days,next_date"));
    if (!saved?.length) throw new FormError("This schedule changed after you opened it. Refresh the page.");
    refresh();
    return { text: `${a.name} fixed`, detail: `Every ${daysText(saved[0].schedule_days)}, next on ${formatDate(saved[0].next_date, true)}.` };
  });
}

/** Turns separate schedules for one pay into one that comes twice a month. */
export async function combinePay(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    const all = must(await supabase.from("allowances").select("id,wallet_id,name,amount_centavos,schedule_days,next_date,auto_amount,next_amount_centavos")) ?? [];
    // Worked out again from what is saved now, so an old page can't bring back a payday that was already received.
    const p = payProblems(all).find((x) => x.kind === "twice" && x.key === str(fd, "key") && x.next_date === str(fd, "next_date"));
    if (p?.kind !== "twice") throw new FormError("These schedules changed after you opened the page. Refresh it.");
    check((await supabase.rpc("combine_allowances", { p_ids: p.ids, p_dates: p.dates, p_days: p.days, p_name: p.name })).error);
    refresh();
    return { text: `${p.name} now comes twice a month`, detail: `Every ${daysText(p.days)}, next on ${formatDate(p.next_date, true)}.` };
  });
}

export async function addAllowance(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const row = { ...allowanceFields(fd), auto_amount: str(fd, "auto_amount") === "on" };
    const supabase = await createClient();
    checkNew((await supabase.from("allowances").insert({ id: requestId(fd), ...row })).error);
    refresh();
  });
}

export async function updateAllowance(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const row = allowanceFields(fd);
    // Without a salary the form has no "Adjust to my salary" box, so that setting stays as it is.
    const auto = str(fd, "has_auto") ? { auto_amount: str(fd, "auto_amount") === "on" } : {};
    // Once a pay change has started for this schedule, the amount on screen is the new one, so it replaces both.
    const from = str(fd, "next_amount_from");
    const started = from && date(fd, "old_next_date", "Next allowance date") >= from ? { next_amount_centavos: null, next_amount_from: null } : {};
    const supabase = await createClient();
    // Only from the date that was on screen: an old form must not bring back a payout that was already received.
    const saved = must(
      await supabase.from("allowances").update({ ...row, ...auto, ...started }).eq("id", str(fd, "id")).eq("next_date", date(fd, "old_next_date", "Next allowance date")).select("id"),
    );
    if (!saved?.length) throw new FormError("This schedule changed after you opened it. Refresh the page, then edit it again.");
    refresh();
  });
}

/** A payout that didn't come: only the next date moves. */
export async function skipAllowance(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = str(fd, "id");
    const from = date(fd, "next_date", "Next allowance date");
    const supabase = await createClient();
    const a = must(await supabase.from("allowances").select("name,schedule_days").eq("id", id).maybeSingle());
    if (!a) throw new FormError("This schedule is gone. Refresh the page.");
    const next = nextPayday(from, a.schedule_days);
    // Only from the date that was on screen, so an old page can't skip a second one.
    const moved = must(await supabase.from("allowances").update({ next_date: next }).eq("id", id).eq("next_date", from).select("id"));
    if (!moved?.length) throw new FormError("This payout was already received or skipped. Refresh the page.");
    refresh();
    return { text: `${a.name} skipped`, detail: `Next ${formatDate(next, true)}. No balance changed.` };
  });
}

export async function receiveAllowance(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = str(fd, "id");
    const from = date(fd, "next_date", "Next allowance date");
    const supabase = await createClient();
    const typed = str(fd, "amount") ? money(fd, "amount", "Amount received") : null;
    if (typed === 0) throw new FormError("Amount must be more than ₱0");
    const a = must(await supabase.from("allowances").select("name,wallet_id,amount_centavos,next_amount_centavos,next_amount_from,auto_amount").eq("id", id).maybeSingle());
    if (!a) throw new FormError("This schedule is gone. Refresh the page.");
    // A tap on an old page, or a second one after the schedule moved, must not add the next payday too.
    if (from > manilaToday() && str(fd, "early") !== "yes") throw new FormError(`The ${formatDate(from)} pay isn't due yet. If it came early, refresh the page and tap Received.`);

    const other = typed != null && (a.auto_amount || typed !== amountOn(a, from));
    const got = await supabase.rpc("receive_allowance", { p_allowance_id: id, p_next_date: from, p_amount: other ? typed : await autoAmountFor(supabase, id) });
    check(got.error);
    const to: string = got.data;
    // Receiving also saves the amount as the usual one. This one is only for that payday, so the usual one goes back.
    const back = other ? await supabase.from("allowances").update({ amount_centavos: a.amount_centavos }).eq("id", id).eq("next_date", to).select("id") : null;
    const { data: income } = await supabase
      .from("transactions")
      .select("id,amount_centavos")
      .eq("wallet_id", a.wallet_id)
      .eq("type", "income")
      .eq("category", "allowance")
      .eq("note", a.name)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    refresh();
    const text = income ? `${formatPeso(income.amount_centavos)} received for ${a.name}` : `${a.name} received`;
    const undo = income ? { allowance: id, transaction: income.id, from, to } : undefined;
    if (back && (back.error || !back.data.length)) {
      console.error("usual amount not put back", back.error?.code, back.error?.message);
      return { text, detail: "Your usual amount changed too. Tap Edit on Allowance to set it back.", undo };
    }
    return { text, detail: `Next ${formatDate(to)}${a.auto_amount ? "" : `, ${formatPeso(amountOn(a, to))}`}.`, undo };
  });
}

/** Takes back a payday that was just received: the money leaves the wallet and the schedule returns to that date. */
export async function undoReceive(pay: ReceivedPay): Promise<ActionState> {
  return run(async () => {
    const { allowance, transaction, from, to } = pay;
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) throw new FormError("Something went wrong. Try again.");
    const supabase = await createClient();
    const moveDate = (was: string, date: string) => supabase.from("allowances").update({ next_date: date }).eq("id", allowance).eq("next_date", was).select("id");
    // The date first: it only moves once, so a second tap can't take the money back twice.
    if (!must(await moveDate(to, from))?.length) throw new FormError("This pay was changed since. Check Allowance and Activity.");
    const { error } = await supabase.rpc("delete_transaction", { p_id: transaction });
    if (error) {
      const again = await moveDate(from, to);
      if (again.error) console.error("date not put back after a failed undo", again.error.code, again.error.message);
      check(error);
    }
    refresh();
    return { text: "Undone", detail: `The ${formatDate(from)} pay is waiting again.` };
  });
}

export async function deleteAllowance(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = str(fd, "id");
    const supabase = await createClient();
    check((await supabase.from("allowances").delete().eq("id", id)).error);
    refresh();
  });
}

export async function setBuffer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const buffer = money(fd, "buffer", "Savings buffer");
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims?.sub;
    if (!userId) throw new FormError("You've been signed out. Sign in again.");
    check(
      (
        await supabase
          .from("settings")
          .upsert({ user_id: userId, savings_buffer_centavos: buffer, updated_at: new Date().toISOString() })
      ).error,
    );
    refresh();
  });
}

/* Spending, income, transfers ---------------------------------------- */

/** How a category is doing against its limit, to show after logging spending. Undefined: no limit, or not this month. */
async function limitText(supabase: Supabase, category: string, on: string): Promise<string | undefined> {
  const month = manilaToday().slice(0, 7);
  if (!on.startsWith(month)) return;
  try {
    const limit = (await getCategoryLimits(supabase))[category];
    if (!limit) return;
    const spent = spendByMonth(await getSpending(supabase, `${month}-01`), {}, month).find((m) => m.month === month)?.categories.find((c) => c.name === category)?.total ?? 0;
    return limitState(spent, limit) === "over"
      ? `${category}: ${formatPeso(spent - limit)} over your ${formatPeso(limit)} limit this month.`
      : `${category}: ${formatPeso(limit - spent)} left of ${formatPeso(limit)} this month.`;
  } catch {
    // The spending is saved. Not knowing this must not look like it failed.
  }
}

/** Monthly limits per category. A blank one has no limit. */
export async function setCategoryLimits(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const limits: Limits = {};
    EXPENSE_CATEGORIES.forEach((c, n) => {
      if (!str(fd, `limit-${n}`)) return;
      const limit = money(fd, `limit-${n}`, c.name);
      if (limit > 0) limits[c.name] = limit;
    });
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims?.sub;
    if (!userId) throw new FormError("You've been signed out. Sign in again.");
    check((await supabase.from("settings").upsert({ user_id: userId, category_limits: limits, updated_at: new Date().toISOString() })).error);
    refresh();
  });
}

/** Which pay covers utang, each bill, and food. */
export async function setPayJobs(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const day = (key: string) => (str(fd, key) ? Number(str(fd, key)) : null);
    const bills = Object.fromEntries([...fd.keys()].filter((k) => k.startsWith("bill-") && str(fd, k)).map((k) => [k.slice(5), day(k)]));
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims?.sub;
    if (!userId) throw new FormError("You've been signed out. Sign in again.");
    const pay_jobs = readJobs({ utang: day("utang"), food: day("food"), bills });
    check((await supabase.from("settings").upsert({ user_id: userId, pay_jobs, updated_at: new Date().toISOString() })).error);
    refresh();
  });
}

/** A purchase on SPayLater or TikTok PayLater: its share is added to each monthly bill. No wallet changes until a bill is paid. */
async function payLater(supabase: Supabase, fd: FormData, lenderId: string, amount: number, on: string, log = true): Promise<ToastMessage> {
  const lender = must(await supabase.from("lenders").select("id,name").eq("id", lenderId).maybeSingle());
  if (!lender || !isPayLater(lender.name)) throw new FormError("Pick a wallet or a pay-later app");
  const total = str(fd, "later_total") ? money(fd, "later_total", "Total with fees") : amount;
  if (total < amount) throw new FormError("Total with fees can't be less than the amount");
  const count = Number(str(fd, "later_count"));
  if (!Number.isInteger(count) || count < 1 || count > 120) throw new FormError("Pick how many months to pay");
  const firstDue = date(fd, "later_first_due", "First due date");
  if (firstDue < on) throw new FormError("First due date can't be before the day you bought it");
  const category = str(fd, "category");
  const note = str(fd, "note");
  const { error } = await supabase.rpc("add_paylater_purchase", {
    p_lender_id: lender.id,
    p_title: (note || `${category || "Spending"}, ${formatDate(on).split(", ")[1]}`).slice(0, 100),
    p_amount: amount,
    p_total: total,
    p_months: count,
    p_bought_on: on,
    p_first_due: firstDue,
    p_log: log,
    p_category: category,
    p_note: note,
    p_request_id: requestId(fd),
  });
  check(error);
  refresh();
  const added = count === 1 ? `Added to your ${monthLabel(firstDue.slice(0, 7))} bill.` : `Added to ${count} monthly bills, from ${monthLabel(firstDue.slice(0, 7))}.`;
  const limit = log ? await limitText(supabase, category, on) : undefined;
  return { text: `${formatPeso(amount)} on ${lender.name}`, detail: limit ? `${added} ${limit}` : added };
}

export async function addPurchase(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const amount = money(fd, "amount", "Amount");
    if (amount <= 0) throw new FormError("Amount must be more than ₱0");
    const on = date(fd, "occurred_on", "Bought on");
    fd.set("category", "Shopping");
    return payLater(await createClient(), fd, str(fd, "lender_id"), amount, on, str(fd, "log") === "on");
  });
}

/** A loan: its total is added to the lender's monthly bills, and the cash to the wallet it went into. */
export async function addLoan(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const amount = money(fd, "amount", "You received");
    if (amount <= 0) throw new FormError("You received: must be more than ₱0");
    const on = date(fd, "occurred_on", "Borrowed on");
    const walletId = str(fd, "wallet_id");
    if (!walletId) throw new FormError("Pick where the money went");
    const total = str(fd, "later_total") ? money(fd, "later_total", "Total to pay back") : amount;
    if (total < amount) throw new FormError("Total to pay back can't be less than what you received");
    const count = Number(str(fd, "later_count"));
    if (!Number.isInteger(count) || count < 1 || count > 120) throw new FormError("Months to pay: 1 to 120");
    const firstDue = date(fd, "later_first_due", "First due date");
    if (firstDue < on) throw new FormError("First due date can't be before the day you borrowed");

    const supabase = await createClient();
    const lender = must(await supabase.from("lenders").select("id,name").eq("id", str(fd, "lender_id")).maybeSingle());
    if (!lender) throw new FormError("This lender is gone. Refresh the page.");
    await confirmLoan(supabase, fd, planInstallments(total, count, "monthly", firstDue));
    check(
      (
        await supabase.rpc("add_loan", {
          p_lender_id: lender.id,
          p_title: str(fd, "note") || "Loan",
          p_amount: amount,
          p_total: total,
          p_months: count,
          p_borrowed_on: on,
          p_first_due: firstDue,
          p_wallet_id: walletId === "none" ? null : walletId,
          p_request_id: requestId(fd),
        })
      ).error,
    );
    refresh();
    return {
      text: `${formatPeso(amount)} from ${lender.name}`,
      detail: count === 1 ? `Added to your ${monthLabel(firstDue.slice(0, 7))} bill.` : `Added to ${count} monthly bills, from ${monthLabel(firstDue.slice(0, 7))}.`,
    };
  });
}

export async function removePurchase(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    check((await supabase.rpc("remove_paylater_purchase", { p_purchase_id: str(fd, "id") })).error);
    refresh();
    // If it was the only thing on the bills, its page is gone too.
    const left = await supabase.from("utangs").select("id").eq("id", str(fd, "utang_id")).maybeSingle();
    if (!left.error && !left.data) redirect("/payments#utang");
  });
}

/** Correct a lender's unpaid bills to match its app. */
export async function saveBills(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const [ids, was, amounts, dates] = ["bill_id", "was", "amount", "due_date"].map((k) => fd.getAll(k).map(String));
    const bills = ids.map((id, n) => {
      const due = dates[n] ?? "";
      if (!DATE_RE.test(due)) throw new FormError("Due date: pick a date");
      const amount = parsePeso(amounts[n]);
      if (amount == null || amount < 0) throw new FormError(`${formatDate(due)}: enter an amount like 1,234.50`);
      return { id, was: Number(was[n]), amount, due_date: due };
    });
    const supabase = await createClient();
    check((await supabase.rpc("save_monthly_bills", { p_utang_id: str(fd, "utang_id"), p_bills: bills })).error);
    refresh();
  });
}

export async function recordCash(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const walletId = str(fd, "wallet_id");
    const type = str(fd, "type") === "income" ? "income" : "expense";
    if (!walletId) throw new FormError("Pick a wallet");
    const amount = money(fd, "amount", "Amount");
    if (amount <= 0) throw new FormError("Amount must be more than ₱0");
    const on = str(fd, "occurred_on");
    if (on && !DATE_RE.test(on)) throw new FormError("Pick a valid date");
    const supabase = await createClient();
    if (type === "expense" && walletId.startsWith(LATER_PREFIX))
      return payLater(supabase, fd, walletId.slice(LATER_PREFIX.length), amount, on || manilaToday());
    check(
      (
        await supabase.rpc("record_cash", {
          p_wallet_id: walletId,
          p_type: type,
          p_amount: amount,
          p_category: str(fd, "category"),
          p_note: str(fd, "note"),
          p_on: on || null,
          p_request_id: requestId(fd),
        })
      ).error,
    );
    refresh();
    const detail = type === "expense" ? await limitText(supabase, str(fd, "category"), on || manilaToday()) : undefined;
    if (detail) return { text: "Spending logged", detail };
  });
}

export async function transfer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const from = str(fd, "from_wallet_id");
    const to = str(fd, "to_wallet_id");
    if (!from || !to) throw new FormError("Pick both wallets");
    if (from === to) throw new FormError("Pick two different wallets");
    const amount = money(fd, "amount", "Amount");
    if (amount <= 0) throw new FormError("Amount must be more than ₱0");
    const supabase = await createClient();
    check(
      (await supabase.rpc("transfer_between", { p_from: from, p_to: to, p_amount: amount, p_note: str(fd, "note"), p_request_id: requestId(fd) }))
        .error,
    );
    refresh();
  });
}

export async function deleteTransaction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    const id = str(fd, "id");
    const t = must(await supabase.from("transactions").select("purchase_id").eq("id", id).maybeSingle());
    // Bought with a pay-later app: it leaves the monthly bills too, and takes this spending with it.
    if (t?.purchase_id) check((await supabase.rpc("remove_paylater_purchase", { p_purchase_id: t.purchase_id })).error);
    else check((await supabase.rpc("delete_transaction", { p_id: id })).error);
    refresh();
  });
}

/* Edit & delete ------------------------------------------------------ */

export async function renameWallet(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const name = str(fd, "name");
    if (!name) throw new FormError("Name is required");
    const supabase = await createClient();
    check((await supabase.from("wallets").update({ name, type: str(fd, "type") }).eq("id", str(fd, "id"))).error);
    refresh();
  });
}

export async function deleteWallet(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    check((await supabase.from("wallets").delete().eq("id", str(fd, "id"))).error);
    refresh();
  });
}

export async function renameUtang(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const title = str(fd, "title");
    if (!title) throw new FormError("Name is required");
    const supabase = await createClient();
    check((await supabase.from("utangs").update({ title }).eq("id", str(fd, "id"))).error);
    refresh();
  });
}

export async function deleteLender(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    const { error } = await supabase.from("lenders").delete().eq("id", str(fd, "id"));
    if (error?.code === "23503") throw new FormError("This lender still has utang or a credit line. Delete those first.");
    check(error);
    refresh();
  });
}

/* Credit lines ------------------------------------------------------- */

function creditFields(fd: FormData) {
  const dueDay = Number(str(fd, "due_day"));
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) throw new FormError("Due day: 1 to 31");
  return {
    limit_centavos: money(fd, "limit", "Credit limit"),
    balance_centavos: money(fd, "balance", "Balance owed"),
    min_due_centavos: money(fd, "min_due", "Minimum due"),
    due_day: dueDay,
    next_due_date: date(fd, "next_due_date", "Next due date"),
  };
}

export async function addCreditLine(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const lenderId = str(fd, "lender_id");
    if (!lenderId) throw new FormError("Pick a lender");
    const supabase = await createClient();
    // Blank name: use the lender's, so "Maya Credit" never ends up labelled GCredit.
    const lender = must(await supabase.from("lenders").select("name").eq("id", lenderId).maybeSingle());
    const name = str(fd, "name") || lender?.name.replace(/^GCash /, "");
    if (!name) throw new FormError("Name is required");
    checkNew((await supabase.from("credit_lines").insert({ id: requestId(fd), lender_id: lenderId, name, ...creditFields(fd) })).error);
    refresh();
  });
}

export async function updateCreditLine(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    check((await supabase.from("credit_lines").update(creditFields(fd)).eq("id", str(fd, "id"))).error);
    refresh();
  });
}

export async function payCreditLine(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const walletId = str(fd, "wallet_id");
    if (!walletId) throw new FormError("Pick the wallet you paid from");
    const amount = money(fd, "amount", "Amount");
    const supabase = await createClient();
    check(
      (await supabase.rpc("pay_credit_line", { p_credit_line_id: str(fd, "id"), p_wallet_id: walletId, p_amount: amount, p_request_id: requestId(fd) }))
        .error,
    );
    refresh();
    // The payment is saved. A failed read only means a plainer message.
    const { data } = await supabase.from("credit_lines").select("name,balance_centavos").eq("id", str(fd, "id")).maybeSingle();
    if (!data) return;
    if (data.balance_centavos === 0) return { text: `${data.name} is fully paid!`, detail: "Nothing owed on it now.", party: true };
    return { text: `Paid ${formatPeso(amount)} to ${data.name}`, detail: `${formatPeso(data.balance_centavos)} to go` };
  });
}

export async function deleteCreditLine(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    check((await supabase.from("credit_lines").delete().eq("id", str(fd, "id"))).error);
    refresh();
  });
}

/* Bills --------------------------------------------------------------- */

function billFields(fd: FormData) {
  const name = str(fd, "name");
  if (!name) throw new FormError("Give the bill a name");
  const amount = money(fd, "amount", "Amount");
  if (amount <= 0) throw new FormError("Amount must be more than ₱0");
  const every = Number(str(fd, "repeat_every"));
  const byDay = str(fd, "repeat-unit") === "days";
  if (!Number.isInteger(every) || every < 1 || every > (byDay ? 365 : 12)) throw new FormError(byDay ? "Pay every: 1 to 365 days" : "Pay every: 1 to 12 months");
  const totalText = str(fd, "payments_total");
  const total = totalText === "" ? null : Number(totalText);
  if (total != null && (!Number.isInteger(total) || total < 1 || total > 600)) throw new FormError("Number of payments: 1 to 600, or blank if it has no end");
  const made = Number(str(fd, "payments_made") || "0");
  if (!Number.isInteger(made) || made < 0) throw new FormError("Already paid: enter 0 or more");
  if (total != null && made > total) throw new FormError("Already paid can't be more than the number of payments");
  const next = date(fd, "next_due_date", "Next due date");
  const as = str(fd, "spend_as");
  if (as && !EXPENSE_CATEGORIES.some((c) => c.name === as)) throw new FormError("Pick a category from the list");
  return { name, spend_as: as || null, amount_centavos: amount, interval_months: byDay ? 1 : every, interval_days: byDay ? every : null, payments_total: total, payments_made: made, next_due_date: next };
}

/** The answer to "Always due on the last day of the month", or null when it wasn't asked. */
const monthEnd = (fd: FormData) => (str(fd, "has_month_end") ? str(fd, "month_end") === "on" : null);

export async function addBill(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const row = billFields(fd);
    const supabase = await createClient();
    const due_day = billDueDay(row.next_due_date, null, row.interval_days ? null : monthEnd(fd));
    checkNew((await supabase.from("bills").insert({ id: requestId(fd), ...row, due_day })).error);
    refresh();
    return { text: `${row.name} added`, detail: `Next due ${formatDate(row.next_due_date, true)}` };
  });
}

export async function updateBill(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const row = billFields(fd);
    const was = date(fd, "old_due_date", "Next due date");
    // A bill by the day has no day of the month to keep.
    const day = row.interval_days ? null : billDueDay(row.next_due_date, str(fd, "was_days") ? null : was, monthEnd(fd));
    const supabase = await createClient();
    // Only from the due date that was on screen: an old form must not bring back a payment that was already made.
    const saved = must(
      await supabase
        .from("bills")
        .update({ ...row, ...(day != null ? { due_day: day } : {}) })
        .eq("id", str(fd, "id"))
        .eq("next_due_date", was)
        .select("id"),
    );
    if (!saved?.length) throw new FormError("This bill changed after you opened it. Refresh the page, then edit it again.");
    refresh();
  });
}

export async function payBill(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = str(fd, "id");
    const walletId = str(fd, "wallet_id");
    if (!walletId) throw new FormError("Pick the wallet you paid from");
    const amount = money(fd, "amount", "Amount");
    const supabase = await createClient();
    check(
      (
        await supabase.rpc("pay_bill", {
          p_request_id: requestId(fd),
          p_bill_id: id,
          p_due_date: date(fd, "due_date", "Due date"),
          p_amount: amount,
          p_wallet_id: walletId === "none" ? null : walletId,
          p_paid_on: str(fd, "paid_on") ? date(fd, "paid_on", "Date paid") : null,
        })
      ).error,
    );
    refresh();
    // The payment is saved. A failed read only means a plainer message.
    const { data } = await supabase.from("bills").select("name,next_due_date,payments_total,payments_made,spend_as").eq("id", id).maybeSingle();
    if (!data) return;
    const limit = data.spend_as ? await limitText(supabase, data.spend_as, str(fd, "paid_on") || manilaToday()) : undefined;
    if (data.payments_total != null && data.payments_made >= data.payments_total)
      return { text: `${data.name} is fully paid!`, detail: "That was the last payment.", party: true };
    return {
      text: `Paid ${formatPeso(amount)} for ${data.name}`,
      detail: `${data.payments_total != null ? `${data.payments_made} of ${data.payments_total} paid · ` : ""}next ${formatDate(data.next_due_date)}${limit ? `. ${limit}` : ""}`,
    };
  });
}

export async function undoBillPayment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    check((await supabase.rpc("undo_bill_payment", { p_transaction_id: str(fd, "transaction_id") })).error);
    refresh();
  });
}

export async function deleteBill(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    check((await supabase.from("bills").delete().eq("id", str(fd, "id"))).error);
    refresh();
  });
}

/* Profile & salary cap ---------------------------------------------- */

async function autoAmountFor(supabase: Awaited<ReturnType<typeof createClient>>, allowanceId: string) {
  const a = must(await supabase.from("allowances").select("auto_amount").eq("id", allowanceId).maybeSingle());
  if (!a?.auto_amount) return null;
  const settings = await getSettings(supabase);
  if (settings.monthly_salary_centavos <= 0) return null;
  const month = manilaToday().slice(0, 7);
  const dues = (await getUpcomingDues(supabase)).filter((d) => d.due_date.startsWith(month));
  const bills = billsInMonth(await getActiveBills(supabase), month);
  const all = must(await supabase.from("allowances").select("schedule_days"));
  const { perPayout } = suggestedAllowance(
    settings,
    dues.reduce((s, d) => s + d.amount_centavos, 0) + bills,
    payoutsPerMonth(all ?? []),
  );
  if (perPayout <= 0)
    throw new FormError("Dues, bills and savings use up your whole salary this month. Tap \"Use a fixed amount\" on the Allowance page first.");
  return perPayout;
}

function percent(fd: FormData, key: string, label: string) {
  const v = Number(str(fd, key));
  if (!Number.isInteger(v) || v < 0 || v > 100) throw new FormError(`${label}: 0 to 100`);
  return v;
}

export async function saveProfile(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims?.sub;
    if (!userId) throw new FormError("You've been signed out. Sign in again.");
    const row = {
      user_id: userId,
      display_name: str(fd, "display_name") || null,
      monthly_salary_centavos: money(fd, "salary", "Monthly salary"),
      utang_cap_percent: percent(fd, "utang_cap_percent", "Utang cap"),
      savings_percent: percent(fd, "savings_percent", "Savings"),
      savings_buffer_centavos: money(fd, "buffer", "Savings buffer"),
      updated_at: new Date().toISOString(),
    };
    // A pay change that has started is the salary on screen, so what is typed now replaces it.
    const planned = must(await supabase.from("settings").select("next_salary_from").maybeSingle())?.next_salary_from;
    const started = planned && planned <= manilaToday() ? { next_salary_centavos: null, next_salary_from: null } : {};
    if (row.utang_cap_percent + row.savings_percent > 100) throw new FormError("Utang cap + savings can't be more than 100%");
    check((await supabase.from("settings").upsert({ ...row, ...started })).error);
    refresh();
  });
}

/** Plans a new salary from a later month on, or removes the plan. Fixed allowances change by the same share. */
export async function setPayChange(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const remove = str(fd, "remove") === "yes";
    const salary = remove ? null : money(fd, "new_salary", "New monthly pay");
    const month = str(fd, "from");
    if (!remove && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new FormError("Pick the month it starts");
    const supabase = await createClient();
    check((await supabase.rpc("set_pay_change", { p_salary: salary, p_from: remove ? null : `${month}-01` })).error);
    refresh();
    return remove ? { text: "Pay change removed" } : { text: "Pay change saved", detail: `${formatPeso(salary!)} a month from ${monthLabel(month)}` };
  });
}

export async function setEmailReminders(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const on = str(fd, "on") === "yes";
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims?.sub;
    if (!userId) throw new FormError("You've been signed out. Sign in again.");
    check((await supabase.from("settings").upsert({ user_id: userId, email_reminders: on, updated_at: new Date().toISOString() })).error);
    refresh();
    return on ? { text: "Email reminders are on", detail: "They come around 9 AM when something is due." } : { text: "Email reminders are off" };
  });
}

export async function setEmailBackup(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const on = str(fd, "on") === "yes";
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims?.sub;
    if (!userId) throw new FormError("You've been signed out. Sign in again.");
    check((await supabase.from("settings").upsert({ user_id: userId, email_backup: on, updated_at: new Date().toISOString() })).error);
    refresh();
    return on ? { text: "Weekly backup is on", detail: "It comes around 9 AM, then every 7 days." } : { text: "Weekly backup is off" };
  });
}

export async function setPassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const password = String(fd.get("password") ?? "");
    if (password.length < 8) throw new FormError("Password: use at least 8 characters");
    if (password !== String(fd.get("confirm") ?? "")) throw new FormError("The two passwords don't match");
    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw new FormError(passwordErrorText(error));
  });
}

/** Deletes the login and everything in it. Ends on the sign-in page, which also clears the copies on this device. */
export async function deleteAccount(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const email = String(data?.claims?.email ?? "");
    if (!email) throw new FormError("You've been signed out. Sign in again.");
    if (str(fd, "email").toLowerCase() !== email.toLowerCase()) throw new FormError(`That doesn't match. Type ${email}`);
    check((await supabase.rpc("delete_account")).error);
    // The session went with the account. This only clears it from this device.
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login?deleted=1");
  });
}

export async function setAllowanceAuto(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    check(
      (await supabase.from("allowances").update({ auto_amount: str(fd, "auto") === "true" }).eq("id", str(fd, "id"))).error,
    );
    refresh();
  });
}

/* Available credit ---------------------------------------------------- */

export async function setLenderLimit(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const raw = str(fd, "limit");
    const limit = raw === "" ? null : money(fd, "limit", "Credit limit");
    const supabase = await createClient();
    check((await supabase.from("lenders").update({ credit_limit_centavos: limit }).eq("id", str(fd, "id"))).error);
    refresh();
  });
}
