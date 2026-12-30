// Ranks your lenders for a new loan by what it would cost you. Amounts are integer centavos.
import { duesByMonth, type Due } from "./budget.ts";
import { daysBetween } from "./dates.ts";
import { SEC_CAP, termsFor, type LoanTerms, type Shop } from "./loan-terms.ts";
import { addMonths, planInstallments, type PlannedInstallment } from "./schedule.ts";
import type { Frequency, LenderKind } from "./types.ts";

export type Purpose = "cash" | Shop;

/** A cost learned from a real loan: percent a month on the balance, all fees included. */
export type KnownRate = { monthly: number; from: "own" | "quote" };

export type SuggestLender = {
  id: string;
  name: string;
  kind: LenderKind;
  /** Null when no limit is saved. */
  available: number | null;
  known?: KnownRate;
};

export type Basis = "quote" | "own" | "published" | "unknown";

export type Option = {
  id: string;
  name: string;
  basis: Basis;
  /** Months to repay. Differs from what was asked when the lender doesn't offer that. */
  months: number;
  sameTerm: boolean;
  /** Repaid on top of the money you get. Null: no figure to go by. */
  extra: { low: number | null; high: number | null };
  /** The high end is the SEC cap, not something the lender said. */
  capUsed: boolean;
  /** Worst case per month, or null when unknown. */
  monthly: number | null;
  /** Largest month once this loan is added, utang and bills together, worst case. */
  peak: { month: string; total: number };
  /** First month this loan puts over your utang cap. Bills don't count toward the cap. */
  overCap: { month: string; total: number } | null;
  /** What to pay back and when, worst case. */
  plan: PlannedInstallment[];
  /** Percent taken out before you get the money. */
  upfront: number;
  terms: LoanTerms | null;
};

export type Skipped = { id: string; name: string; reason: "limit" | "no-limit" | "minimum" | "shop"; available: number | null; min?: number };

/** Total repaid for `amount` at a monthly percent on the balance, in equal payments. */
export function repayOnBalance(amount: number, monthly: number, months: number): number {
  const r = monthly / 100;
  return r === 0 ? amount : Math.round((amount * r * months) / (1 - (1 + r) ** -months));
}

/** The monthly percent on the balance that turns `amount` into `total` over equal payments. */
export function impliedRate(amount: number, total: number, count: number, periodMonths = 1): number {
  if (amount <= 0 || total <= amount) return 0;
  const each = total / count;
  const worth = (r: number) => Array.from({ length: count }, (_, i) => each / (1 + r) ** ((i + 1) * periodMonths)).reduce((a, b) => a + b, 0);
  let lo = 0;
  let hi = 1;
  while (worth(hi) > amount && hi < 1024) hi *= 2;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (worth(mid) > amount) lo = mid;
    else hi = mid;
  }
  return hi * 100;
}

export type PastLoan = {
  lender_id: string;
  principal_centavos: number;
  total_payable_centavos: number;
  installment_count: number;
  frequency: Frequency;
  start_date: string;
  first_due_date: string;
};

/** A loan or purchase inside a lender's monthly bills. The utang holding them only knows totals, never the fee. */
export type LoanRecord = {
  amount_centavos: number;
  total_centavos: number;
  months: number;
  bought_on: string;
  first_due_date: string;
  utang: { lender_id: string };
};

export const fromLoanRecord = (r: LoanRecord): PastLoan => ({
  lender_id: r.utang.lender_id,
  principal_centavos: r.amount_centavos,
  total_payable_centavos: r.total_centavos,
  installment_count: r.months,
  frequency: "monthly",
  start_date: r.bought_on,
  first_due_date: r.first_due_date,
});

/**
 * What each lender really charged you, from your latest loan there. Loans saved with the same borrowed and
 * total amount are skipped: that means the fee wasn't known, not that it was free.
 */
export function ratesFromLoans(loans: PastLoan[]): Map<string, KnownRate> {
  const rates = new Map<string, KnownRate>();
  for (const l of [...loans].sort((a, b) => a.start_date.localeCompare(b.start_date))) {
    if (l.principal_centavos <= 0 || l.total_payable_centavos <= l.principal_centavos) continue;
    const period =
      l.installment_count === 1 ? Math.max(daysBetween(l.start_date, l.first_due_date), 1) / 30 : l.frequency === "15d" ? 0.5 : 1;
    rates.set(l.lender_id, {
      monthly: impliedRate(l.principal_centavos, l.total_payable_centavos, l.installment_count, period),
      from: "own",
    });
  }
  return rates;
}

/** The term closest to what was asked; the longer one when two are as close. */
function pickMonths(asked: number, offered?: number[]) {
  if (!offered || offered.includes(asked)) return asked;
  return [...offered].sort((a, b) => Math.abs(a - asked) - Math.abs(b - asked) || b - a)[0];
}

function costOf(need: number, months: number, terms: LoanTerms | null, known?: KnownRate) {
  // A quote is asked as "money you get", so nothing more comes off. Your own loans don't show what was taken upfront.
  const upfront = known?.from === "quote" ? ([0, 0] as const) : (terms?.upfront ?? ([0, 0] as const));
  const borrow = (i: 0 | 1) => Math.ceil(need / (1 - upfront[i] / 100));
  const principal = borrow(1);
  if (known) {
    const at = (i: 0 | 1) => repayOnBalance(borrow(i), known.monthly, months) - need;
    return { principal, low: at(0), high: at(1) as number | null, capUsed: false, upfront: upfront[1] };
  }
  const c = terms?.cost;
  const at = (i: 0 | 1) => {
    const p = borrow(i);
    const interest = c!.method === "flat" ? Math.round((p * c!.monthly[i] * months) / 100) : repayOnBalance(p, c!.monthly[i], months) - p;
    return p + interest + Math.round((p * c!.added[i]) / 100) - need;
  };
  const low = c ? at(0) : null;
  if (!terms?.capped) return { principal, low, high: c ? at(1) : null, capUsed: false, upfront: upfront[1] };
  const covered = principal <= SEC_CAP.maxPrincipal && months <= SEC_CAP.maxMonths;
  const high = covered ? repayOnBalance(need, SEC_CAP.monthly, months) - need : null;
  return { principal, low, high: high == null ? null : Math.max(high, low ?? 0), capUsed: covered, upfront: upfront[1] };
}

export function suggestLoans({
  lenders,
  need,
  months: asked,
  purpose,
  dues,
  bills = [],
  cap = null,
  today,
}: {
  lenders: SuggestLender[];
  need: number;
  months: number;
  purpose: Purpose;
  /** Unpaid utang. */
  dues: Due[];
  bills?: Due[];
  /** Null: no cap to check. */
  cap?: number | null;
  today: string;
}): { options: Option[]; skipped: Skipped[] } {
  const utangByMonth = duesByMonth(dues);
  const allByMonth = duesByMonth([...dues, ...bills]);
  const options: Option[] = [];
  const skipped: Skipped[] = [];

  for (const l of lenders) {
    const terms = termsFor(l.name);
    const base = { id: l.id, name: l.name, available: l.available };
    // Cash can pay for anything; shop credit only works in its own shop. Lenders you added go by their kind.
    const usable = terms ? terms.cash || terms.shop === purpose : l.kind === "cash_loan" || purpose !== "cash";
    if (!usable) {
      skipped.push({ ...base, reason: "shop" });
      continue;
    }
    if (l.available == null) {
      skipped.push({ ...base, reason: "no-limit" });
      continue;
    }
    const months = pickMonths(asked, terms?.months);
    const cost = costOf(need, months, terms, l.known);
    if (cost.principal > l.available) {
      skipped.push({ ...base, reason: "limit" });
      continue;
    }
    if (terms?.min && cost.principal < terms.min) {
      skipped.push({ ...base, reason: "minimum", min: terms.min });
      continue;
    }
    // With no figure at all, the money itself still has to come back, so that is the least each month gets.
    const plan = planInstallments(need + (cost.high ?? cost.low ?? 0), months, "monthly", addMonths(today, 1));
    const added = (to: Map<string, number>) =>
      plan.map((p) => ({ month: p.due_date.slice(0, 7), total: (to.get(p.due_date.slice(0, 7)) ?? 0) + p.amount_centavos }));
    const peak = added(allByMonth).reduce((a, b) => (b.total > a.total ? b : a));
    const overCap = cap == null ? null : (added(utangByMonth).find((m) => m.total > cap) ?? null);
    options.push({
      id: l.id,
      name: l.name,
      basis: l.known?.from ?? (terms?.cost ? "published" : "unknown"),
      months,
      sameTerm: months === asked,
      extra: { low: cost.low, high: cost.high },
      capUsed: cost.capUsed,
      monthly: cost.high == null ? null : Math.max(...plan.map((p) => p.amount_centavos)),
      peak,
      overCap,
      plan,
      upfront: cost.upfront,
      terms,
    });
  }

  // The term you asked for first, then the lowest worst case. No known worst case goes last.
  const rank = (o: Option) => o.extra.high ?? Infinity;
  options.sort(
    (a, b) =>
      Number(b.sameTerm) - Number(a.sameTerm) ||
      (rank(a) === rank(b) ? 0 : rank(a) - rank(b)) ||
      (a.extra.low ?? Infinity) - (b.extra.low ?? Infinity) ||
      a.name.localeCompare(b.name),
  );
  return { options, skipped };
}
