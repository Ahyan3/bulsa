// Mirrors public.create_utang in SQL so the app can preview a schedule before saving.
import { addDays } from "./dates.ts";
import type { Frequency } from "./types.ts";

export type PlannedInstallment = { seq: number; due_date: string; amount_centavos: number };

/** Adds n months, clamping to the last day (Jan 31 + 1 month = Feb 28/29), like Postgres. */
export function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

export function planInstallments(total: number, count: number, frequency: Frequency, firstDue: string): PlannedInstallment[] {
  const each = Math.floor(total / count);
  return Array.from({ length: count }, (_, i) => ({
    seq: i + 1,
    due_date:
      frequency === "15d" ? addDays(firstDue, 15 * i) : frequency === "30d" ? addDays(firstDue, 30 * i) : addMonths(firstDue, i),
    amount_centavos: i === count - 1 ? total - each * (count - 1) : each,
  }));
}
