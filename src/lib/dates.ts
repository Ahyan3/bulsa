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

const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** [15, 31] -> "15th and last day" */
export function daysText(days: number[]): string {
  const names = days.map((d) => (d === 31 ? "last day" : ordinal(d)));
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names.join();
}

/**
 * Dates to pick as a schedule's next one: from the payday before today, in case it wasn't logged yet, to two months
 * ahead. `keep` is the date it has now, so that one can always stay when it fits.
 */
export function paydayChoices(days: number[], today: string, keep = today): string[] {
  const start = addDays(today, -31);
  const before: string[] = [];
  for (let d = nextPayday(start, days); d < today; d = nextPayday(d, days)) before.push(d);
  const first = [before.at(-1) ?? today, keep].sort()[0];
  const until = [addDays(today, 62), keep].sort()[1];
  const list: string[] = [];
  for (let d = nextPayday(addDays(first, -1), days); d <= until; d = nextPayday(d, days)) list.push(d);
  return list;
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
