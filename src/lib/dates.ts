// Due dates are plain dates (YYYY-MM-DD) in Asia/Manila.
export const TZ = "Asia/Manila";

export function manilaToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** The current time, for "Last updated 2:15 PM". */
export const now = () => Date.now();

/** Manila date of a timestamp from the database. */
export function manilaDate(timestamp: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(timestamp));
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000,
  );
}

/**
 * First payday after `after`, from days of the month (15, 30). Days past the end of a month land on its
 * last day. Mirrors public.next_schedule_date in SQL.
 */
export function nextPayday(after: string, days: number[]): string {
  const [y, m] = after.split("-").map(Number);
  for (let i = 0; i < 2; i++) {
    const last = new Date(Date.UTC(y, m + i, 0)).getUTCDate();
    const first = new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 8);
    const next = days
      .map((d) => `${first}${String(Math.min(d, last)).padStart(2, "0")}`)
      .sort()
      .find((d) => d > after);
    if (next) return next;
  }
  return addDays(after, 30);
}

/** "2026-12-15" -> "Tue, Dec 15" */
export function formatDate(date: string, withYear = false): string {
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  }).format(new Date(`${date}T00:00:00Z`));
}

export function relativeDue(date: string, today = manilaToday()): string {
  const n = daysBetween(today, date);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "1 day late";
  if (n < 0) return `${-n} days late`;
  return `in ${n} days`;
}
