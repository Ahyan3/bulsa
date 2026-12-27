import type { ActivityRow } from "./activity.ts";
import { formatPeso } from "./money.ts";

/** Lowercase, and without accents, so "jose" finds "José". */
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const LONG_DATE = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" });

const KIND: Record<string, string> = { expense: "spending expense", income: "income money in", payment: "payment paid", transfer: "transfer" };

/** "₱1,500" -> "1500", "dec 20," -> ["dec", "20"]. Empty when there is nothing to look for. */
export function searchWords(query: string): string[] {
  return plain(query)
    .slice(0, 100)
    .replace(/₱/g, "")
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .split(/[\s,·→]+/)
    .filter(Boolean);
}

/**
 * Whether an entry has every word. `text` is what its line shows. A number is an amount, or a whole number in the
 * text or date: 150 finds ₱150.00 and ₱150.75, never ₱1,500.00.
 */
export function matches(t: ActivityRow, text: string, words: string[]): boolean {
  const lender = t.installment?.utang?.lender?.name ?? t.credit_line?.lender?.name ?? t.purchase?.utang?.lender?.name;
  const hay = plain([text, lender, t.category, t.note, KIND[t.type], LONG_DATE.format(new Date(`${t.occurred_on}T00:00:00Z`)), t.occurred_on].filter(Boolean).join(" "));
  const amount = formatPeso(Math.abs(t.amount_centavos)).replace(/[^\d.]/g, "");
  return words.every((w) => {
    if (!/^\d+(?:\.\d*)?$/.test(w)) return hay.includes(w);
    const [pesos, centavos = ""] = w.split(".");
    if (amount.startsWith(`${Number(pesos)}.${centavos}`)) return true;
    return new RegExp(`(?<![\\d.])${w.replace(".", "\\.")}(?!\\d)`).test(hay);
  });
}
