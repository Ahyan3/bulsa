import { nextBillDate } from "./bills.ts";
import type { Due } from "./budget.ts";

// When everything is paid off, and what paying more than the dues changes. All amounts are integer centavos.
// Fees are already in what is left. Some lenders take part of them off for paying early and some do not, so no savings are counted.

/** Longest plan worked out: 50 years. A credit line paid down slower than that has no end date. */
const MAX_MONTHS = 600;

export type PlanDebt = {
  id: string;
  name: string;
  lender: string;
  href: string;
  /** Still to pay. */
  left: number;
  /** When it has to be paid. Empty for a credit line with no minimum due. */
  dues: Due[];
  /** A credit line: it keeps charging interest on what is left, which isn't in `left`. */
  revolving: boolean;
};

type PlanUtang = {
  id: string;
  title: string;
  monthly_bills: boolean;
  lender: { name: string } | null;
  installments: { amount_centavos: number; status: string; due_date: string }[];
};
type PlanLine = { id: string; name: string; balance_centavos: number; min_due_centavos: number; due_day: number; next_due_date: string; lender: { name: string } | null };

const byDate = (a: Due, b: Due) => a.due_date.localeCompare(b.due_date);

/** The minimum due every month until the balance is gone. */
function lineDues(c: PlanLine): Due[] {
  const dues: Due[] = [];
  if (c.min_due_centavos <= 0) return dues;
  for (let n = 0, left = c.balance_centavos; left > 0 && n < MAX_MONTHS; n++) {
    const amount_centavos = Math.min(left, c.min_due_centavos);
    dues.push({ due_date: n === 0 ? c.next_due_date : nextBillDate(c.next_due_date, c.due_day, n), amount_centavos });
    left -= amount_centavos;
  }
  return dues;
}

/**
 * Everything still owed, in the order to clear it. Credit lines come first because their interest keeps growing.
 * The rest have a fixed total, so the smallest goes first: it ends soonest and frees its payment for the next one.
 */
export function planDebts(utangs: PlanUtang[], lines: PlanLine[]): PlanDebt[] {
  return [
    ...utangs.map((u) => {
      const dues = u.installments.filter((i) => i.status !== "paid").map(({ due_date, amount_centavos }) => ({ due_date, amount_centavos }));
      const lender = u.lender?.name ?? u.title;
      return { id: u.id, name: u.monthly_bills ? lender : u.title, lender, href: `/utang/${u.id}`, left: total(dues), dues: dues.sort(byDate), revolving: false };
    }),
    ...lines.map((c) => ({ id: c.id, name: c.name, lender: c.lender?.name ?? c.name, href: "/utang#credit-lines", left: c.balance_centavos, dues: lineDues(c), revolving: true })),
  ]
    .filter((d) => d.left > 0)
    .sort((a, b) => Number(b.revolving) - Number(a.revolving) || a.left - b.left || a.name.localeCompare(b.name));
}

const total = (dues: Due[]) => dues.reduce((s, d) => s + d.amount_centavos, 0);

/** The last due date, if every due is paid on time. Null when a credit line has no minimum, or one too small to end it. */
export function lastDueDate(debts: PlanDebt[], today: string): string | null {
  if (debts.some((d) => total(d.dues) < d.left)) return null;
  return debts.flatMap((d) => d.dues.map((x) => x.due_date)).reduce((a, b) => (b > a ? b : a), today);
}

export type PlanMonth = { month: string; paid: number; cleared: string[] };
export type Plan = {
  months: PlanMonth[];
  /** Month each debt is paid off, by id. */
  ends: Map<string, string>;
  /** Month the last one is paid off. Null: these payments never finish it. */
  end: string | null;
};

/**
 * Pays every due in its month, then puts what is left of that month's money on the first debt in the list, and so on.
 * `extra` is added every month from next month. `keep`: the monthly total never goes down when a debt ends; it stays
 * at the highest month reached so far, not counting late dues.
 */
export function runPlan(debts: PlanDebt[], { extra, keep, today }: { extra: number; keep: boolean; today: string }): Plan {
  const start = today.slice(0, 7);
  const list = debts.map((d) => {
    const due = new Map<string, number>();
    for (const x of d.dues) {
      const m = x.due_date.slice(0, 7);
      const k = m < start ? start : m;
      due.set(k, (due.get(k) ?? 0) + x.amount_centavos);
    }
    // `owed`: dues up to this month. Money paid ahead counts toward the next ones.
    return { id: d.id, left: d.left, paid: 0, owed: 0, due };
  });
  const late = total(debts.flatMap((d) => d.dues.filter((x) => x.due_date < today)));
  const lastDue = list.flatMap((d) => [...d.due.keys()]).reduce((a, b) => (b > a ? b : a), start);
  const months: PlanMonth[] = [];
  const ends = new Map<string, string>();
  let highest = 0;

  for (let n = 0; n < MAX_MONTHS && ends.size < list.length; n++) {
    const month = nextBillDate(`${start}-01`, 1, n).slice(0, 7);
    const due = list.reduce((s, d) => s + (d.due.get(month) ?? 0), 0);
    highest = Math.max(highest, n === 0 ? due - late : due);
    let money = n === 0 ? due : (keep ? highest : due) + extra;
    if (money === 0 && month > lastDue) break;
    const before = list.reduce((s, d) => s + d.left, 0);
    const pay = (d: (typeof list)[number], amount: number) => {
      const a = Math.min(amount, money, d.left);
      d.left -= a;
      d.paid += a;
      money -= a;
    };
    for (const d of list) d.owed += d.due.get(month) ?? 0;
    for (const d of list) pay(d, Math.max(d.owed - d.paid, 0));
    for (const d of list) pay(d, money);
    const cleared = list.filter((d) => d.left === 0 && !ends.has(d.id)).map((d) => d.id);
    for (const id of cleared) ends.set(id, month);
    months.push({ month, paid: before - list.reduce((s, d) => s + d.left, 0), cleared });
  }
  return { months, ends, end: ends.size === list.length ? (months.at(-1)?.month ?? start) : null };
}

/** Whole months from one "2027-01" to another. */
export function monthsBetween(from: string, to: string): number {
  const n = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
  return n(to) - n(from);
}
