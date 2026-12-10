"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { parsePeso } from "@/lib/money";
import { DEFAULT_LENDERS, DEFAULT_WALLETS } from "@/lib/types";

export type ActionState = { error?: string; ok?: number } | undefined;

// Runs an action and turns thrown errors into a message the form can show.
async function run(fn: () => Promise<void>): Promise<ActionState> {
  try {
    await fn();
    return { ok: Date.now() };
  } catch (e) {
    unstable_rethrow(e);
    return { error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function str(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}
function money(fd: FormData, key: string, label: string, allowNegative = false) {
  const v = parsePeso(str(fd, key));
  if (v == null || (!allowNegative && v < 0)) throw new Error(`${label}: enter an amount like 1,234.50`);
  return v;
}
function date(fd: FormData, key: string, label: string) {
  const v = str(fd, key);
  if (!DATE_RE.test(v)) throw new Error(`${label}: pick a date`);
  return v;
}
function check(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}
function refresh() {
  revalidatePath("/", "layout");
}

/* Wallets ------------------------------------------------------------ */

export async function addDefaultWallets(_prev: ActionState, _fd: FormData): Promise<ActionState> {
  return run(async () => {
  const supabase = await createClient();
  check((await supabase.from("wallets").insert(DEFAULT_WALLETS)).error);
  refresh();  });
}

export async function addWallet(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
  const name = str(fd, "name");
  const type = str(fd, "type");
  if (!name) throw new Error("Wallet name is required");
  const balance = money(fd, "balance", "Balance", true);
  const supabase = await createClient();
  check((await supabase.from("wallets").insert({ name, type, balance_centavos: balance })).error);
  refresh();  });
}

export async function setWalletBalance(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
  const id = str(fd, "id");
  const balance = money(fd, "balance", "Balance", true);
  const supabase = await createClient();
  check((await supabase.from("wallets").update({ balance_centavos: balance }).eq("id", id)).error);
  refresh();  });
}

export async function setWalletArchived(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
  const id = str(fd, "id");
  const archived = str(fd, "archived") === "true";
  const supabase = await createClient();
  check((await supabase.from("wallets").update({ archived }).eq("id", id)).error);
  refresh();  });
}

/* Lenders & utang ---------------------------------------------------- */

export async function addDefaultLenders(_prev: ActionState, _fd: FormData): Promise<ActionState> {
  return run(async () => {
  const supabase = await createClient();
  const { data } = await supabase.from("lenders").select("name");
  const have = new Set((data ?? []).map((l) => l.name));
  const missing = DEFAULT_LENDERS.filter((l) => !have.has(l.name));
  if (missing.length) check((await supabase.from("lenders").insert(missing)).error);
  refresh();  });
}

export async function addLender(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
  const name = str(fd, "name");
  const kind = str(fd, "kind");
  if (!name) throw new Error("Lender name is required");
  const supabase = await createClient();
  check((await supabase.from("lenders").insert({ name, kind })).error);
  refresh();  });
}

export async function createUtang(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
  const lenderId = str(fd, "lender_id");
  const title = str(fd, "title");
  if (!lenderId) throw new Error("Pick a lender");
  if (!title) throw new Error("Give the utang a name, like 'Phone case order'");
  const principal = money(fd, "principal", "Amount borrowed");
  const total = money(fd, "total", "Total to pay");
  if (total <= 0) throw new Error("Total to pay must be more than ₱0");
  if (total < principal) throw new Error("Total to pay can't be less than the amount borrowed");
  const count = Number(str(fd, "count"));
  if (!Number.isInteger(count) || count < 1 || count > 120) throw new Error("Installments: 1 to 120");
  const frequency = str(fd, "frequency");
  const start = date(fd, "start_date", "Start date");
  const firstDue = date(fd, "first_due_date", "First due date");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_utang", {
    p_lender_id: lenderId,
    p_title: title,
    p_principal: principal,
    p_total: total,
    p_count: count,
    p_frequency: frequency,
    p_start_date: start,
    p_first_due: firstDue,
  });
  check(error);
  refresh();
  redirect(`/utang/${data}`);  });
}

export async function deleteUtang(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
  const id = str(fd, "id");
  const supabase = await createClient();
  check((await supabase.from("utangs").delete().eq("id", id)).error);
  refresh();
  redirect("/utang");  });
}

export async function payInstallment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
  const id = str(fd, "installment_id");
  const walletId = str(fd, "wallet_id");
  if (!walletId) throw new Error("Pick the wallet you paid from");
  const supabase = await createClient();
  check((await supabase.rpc("pay_installment", { p_installment_id: id, p_wallet_id: walletId })).error);
  refresh();  });
}

export async function unpayInstallment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
  const id = str(fd, "installment_id");
  const supabase = await createClient();
  check((await supabase.rpc("unpay_installment", { p_installment_id: id })).error);
  refresh();  });
}

/* Allowance & settings ----------------------------------------------- */

export async function addAllowance(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
  const walletId = str(fd, "wallet_id");
  if (!walletId) throw new Error("Pick the wallet it goes into");
  const name = str(fd, "name") || "Allowance";
  const amount = money(fd, "amount", "Amount");
  if (amount <= 0) throw new Error("Amount must be more than ₱0");
  const days = str(fd, "days")
    .split(/[,\s]+/)
    .filter(Boolean)
    .map(Number);
  if (!days.length || days.some((d) => !Number.isInteger(d) || d < 1 || d > 31))
    throw new Error("Days: numbers 1 to 31, like 15, 30");
  const nextDate = date(fd, "next_date", "Next allowance date");
  const supabase = await createClient();
  check(
    (
      await supabase.from("allowances").insert({
        wallet_id: walletId,
        name,
        amount_centavos: amount,
        schedule_days: [...new Set(days)].sort((a, b) => a - b),
        next_date: nextDate,
      })
    ).error,
  );
  refresh();  });
}

export async function receiveAllowance(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
  const id = str(fd, "id");
  const supabase = await createClient();
  check((await supabase.rpc("receive_allowance", { p_allowance_id: id })).error);
  refresh();  });
}

export async function deleteAllowance(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
  const id = str(fd, "id");
  const supabase = await createClient();
  check((await supabase.from("allowances").delete().eq("id", id)).error);
  refresh();  });
}

export async function setBuffer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
  const buffer = money(fd, "buffer", "Savings buffer");
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) throw new Error("Not signed in");
  check(
    (
      await supabase
        .from("settings")
        .upsert({ user_id: userId, savings_buffer_centavos: buffer, updated_at: new Date().toISOString() })
    ).error,
  );
  refresh();  });
}

/* Spending, income, transfers ---------------------------------------- */

export async function recordCash(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const walletId = str(fd, "wallet_id");
    const type = str(fd, "type") === "income" ? "income" : "expense";
    if (!walletId) throw new Error("Pick a wallet");
    const amount = money(fd, "amount", "Amount");
    if (amount <= 0) throw new Error("Amount must be more than ₱0");
    const on = str(fd, "occurred_on");
    if (on && !DATE_RE.test(on)) throw new Error("Pick a valid date");
    const supabase = await createClient();
    check(
      (
        await supabase.rpc("record_cash", {
          p_wallet_id: walletId,
          p_type: type,
          p_amount: amount,
          p_category: str(fd, "category"),
          p_note: str(fd, "note"),
          p_on: on || null,
        })
      ).error,
    );
    refresh();
  });
}

export async function transfer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const from = str(fd, "from_wallet_id");
    const to = str(fd, "to_wallet_id");
    if (!from || !to) throw new Error("Pick both wallets");
    if (from === to) throw new Error("Pick two different wallets");
    const amount = money(fd, "amount", "Amount");
    if (amount <= 0) throw new Error("Amount must be more than ₱0");
    const supabase = await createClient();
    check(
      (await supabase.rpc("transfer_between", { p_from: from, p_to: to, p_amount: amount, p_note: str(fd, "note") }))
        .error,
    );
    refresh();
  });
}

export async function deleteTransaction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    check((await supabase.rpc("delete_transaction", { p_id: str(fd, "id") })).error);
    refresh();
  });
}

/* Edit & delete ------------------------------------------------------ */

export async function renameWallet(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const name = str(fd, "name");
    if (!name) throw new Error("Name is required");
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
    if (!title) throw new Error("Name is required");
    const supabase = await createClient();
    check((await supabase.from("utangs").update({ title }).eq("id", str(fd, "id"))).error);
    refresh();
  });
}

export async function deleteLender(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    const { error } = await supabase.from("lenders").delete().eq("id", str(fd, "id"));
    if (error?.code === "23503") throw new Error("This lender still has utang or a credit line. Delete those first.");
    check(error);
    refresh();
  });
}

/* Credit lines ------------------------------------------------------- */

function creditFields(fd: FormData) {
  const dueDay = Number(str(fd, "due_day"));
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) throw new Error("Due day: 1 to 31");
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
    if (!lenderId) throw new Error("Pick a lender");
    const name = str(fd, "name");
    if (!name) throw new Error("Name is required");
    const supabase = await createClient();
    check((await supabase.from("credit_lines").insert({ lender_id: lenderId, name, ...creditFields(fd) })).error);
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
    if (!walletId) throw new Error("Pick the wallet you paid from");
    const amount = money(fd, "amount", "Amount");
    const supabase = await createClient();
    check(
      (await supabase.rpc("pay_credit_line", { p_credit_line_id: str(fd, "id"), p_wallet_id: walletId, p_amount: amount }))
        .error,
    );
    refresh();
  });
}

export async function deleteCreditLine(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient();
    check((await supabase.from("credit_lines").delete().eq("id", str(fd, "id"))).error);
    refresh();
  });
}
