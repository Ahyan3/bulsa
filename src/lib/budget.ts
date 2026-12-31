// Salary cap math. All amounts are integer centavos.

export type BudgetSettings = {
  monthly_salary_centavos: number;
  utang_cap_percent: number;
  savings_percent: number;
};

/** A new monthly salary, and the first day of the month it starts. */
export type PayChange = { salary: number; from: string };

/** The salary in a month ("2027-02"), with a planned pay change counted from the month it starts. */
export const salaryIn = (month: string, salary: number, change: PayChange | null) => (change && month >= change.from.slice(0, 7) ? change.salary : salary);

export type Due = { due_date: string; amount_centavos: number };

export const pct = (amount: number, percent: number) => Math.floor((amount * percent) / 100);

export function utangCap(s: BudgetSettings) {
  return pct(s.monthly_salary_centavos, s.utang_cap_percent);
}

export function savingsTarget(s: BudgetSettings) {
  return pct(s.monthly_salary_centavos, s.savings_percent);
}

/** Sum of dues per month: { "2026-12": 150000, ... } */
export function duesByMonth(dues: Due[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of dues) {
    const k = d.due_date.slice(0, 7);
    m.set(k, (m.get(k) ?? 0) + d.amount_centavos);
  }
  return m;
}

/** Dues grouped under their month, nearest month and nearest due date first. */
export function groupByMonth<T extends { date: string; amount: number }>(dues: T[]): { month: string; total: number; dues: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const d of [...dues].sort((a, b) => a.date.localeCompare(b.date))) {
    const k = d.date.slice(0, 7);
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  return [...groups].map(([month, list]) => ({ month, total: list.reduce((s, d) => s + d.amount, 0), dues: list }));
}

/** Months where dues go over the cap. */
export function monthsOverCap(dues: Due[], cap: number): { month: string; total: number }[] {
  return [...duesByMonth(dues)]
    .filter(([, total]) => total > cap)
    .map(([month, total]) => ({ month, total }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

/**
 * What is left to live on this month after utang dues and savings, split per allowance payout.
 * payoutsPerMonth = how many times allowance arrives in a month (e.g. 15 & 30 = 2).
 */
export function suggestedAllowance(s: BudgetSettings, monthDues: number, payoutsPerMonth: number) {
  const spendable = s.monthly_salary_centavos - monthDues - savingsTarget(s);
  const perPayout = payoutsPerMonth > 0 ? Math.floor(Math.max(spendable, 0) / payoutsPerMonth) : 0;
  return { spendable, perPayout };
}

/** How much more you could borrow per month and stay under the cap, given your heaviest month. */
export function borrowingRoom(s: BudgetSettings, dues: Due[], fromMonth: string) {
  const cap = utangCap(s);
  const future = [...duesByMonth(dues)].filter(([k]) => k >= fromMonth).map(([, v]) => v);
  const heaviest = future.length ? Math.max(...future) : 0;
  return Math.max(cap - heaviest, 0);
}

export function monthLabel(month: string) {
  return new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", month: "short", year: "numeric" }).format(
    new Date(`${month}-01T00:00:00Z`),
  );
}

export type DueNow = { month: string; utang: number; bills: number };

/** Utang and bills still to pay this month, late ones included. With nothing left this month, the next month that has some. */
export function dueNow(utang: Due[], bills: Due[], month: string): DueNow {
  const inMonth = (d: Due) => (d.due_date.slice(0, 7) < month ? month : d.due_date.slice(0, 7));
  const shown = [...utang, ...bills].map(inMonth).sort()[0] ?? month;
  const total = (dues: Due[]) => dues.filter((d) => inMonth(d) === shown).reduce((s, d) => s + d.amount_centavos, 0);
  return { month: shown, utang: total(utang), bills: total(bills) };
}
