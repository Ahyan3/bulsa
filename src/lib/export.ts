import { formatDate } from "./dates.ts";

/** Every table with something the person typed in. saved_requests is only for telling retries apart. Same list as import_data in SQL. */
export const EXPORT_TABLES = [
  "settings",
  "wallets",
  "lenders",
  "utangs",
  "installments",
  "paylater_purchases",
  "credit_lines",
  "bills",
  "allowances",
  "transactions",
] as const;

type Table = (typeof EXPORT_TABLES)[number];
type Row = Record<string, unknown>;
export type Tables = Record<Table, Row[]>;
export type Backup = { exported_on: string; tables: Tables };

/** Columns that hold another row's id, and the table it is in. */
const LINKS: Partial<Record<Table, Record<string, Table>>> = {
  utangs: { lender_id: "lenders" },
  installments: { utang_id: "utangs", paid_from_wallet_id: "wallets" },
  paylater_purchases: { utang_id: "utangs" },
  credit_lines: { lender_id: "lenders" },
  allowances: { wallet_id: "wallets" },
  transactions: {
    wallet_id: "wallets",
    to_wallet_id: "wallets",
    installment_id: "installments",
    credit_line_id: "credit_lines",
    bill_id: "bills",
    purchase_id: "paylater_purchases",
  },
};

/** The file itself, the same from Download my data and by email. Amounts are in centavos. */
export const backupFile = (tables: unknown, today: string) => JSON.stringify({ app: "Bulsa", exported_on: today, amounts: "PHP centavos", tables }, null, 2);

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NOT_BACKUP = "That isn't a Bulsa backup. Pick the file from Download my data, named like bulsa-2026-12-24.json.";
const NEWER = "This backup is from a newer version of Bulsa. Refresh the page, then try again.";
const DAMAGED = "This backup is damaged or was changed, so it can't be imported. Try another copy.";

const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

/** Reads a downloaded file. Anything missing, repeated or pointing nowhere is refused here, before a row is touched. */
export function readBackup(text: string): { backup: Backup } | { error: string } {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return { error: text.trimStart().startsWith('{\n  "app": "Bulsa"') ? DAMAGED : NOT_BACKUP };
  }
  if (!isRow(file) || file.app !== "Bulsa" || !isRow(file.tables)) return { error: NOT_BACKUP };
  const { tables, exported_on } = file;
  if (typeof exported_on !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(exported_on) || Number.isNaN(Date.parse(exported_on))) return { error: DAMAGED };
  if (Object.keys(tables).some((t) => !(EXPORT_TABLES as readonly string[]).includes(t))) return { error: NEWER };

  const ids = new Map<Table, Set<string>>();
  for (const t of EXPORT_TABLES) {
    const rows = tables[t];
    if (!Array.isArray(rows) || !rows.every(isRow)) return { error: DAMAGED };
    const columns = Object.keys(rows[0] ?? {}).sort().join();
    if (rows.some((r) => Object.keys(r).sort().join() !== columns)) return { error: DAMAGED };
    if (rows.some((r) => Object.entries(r).some(([k, v]) => k.endsWith("_centavos") && v !== null && !Number.isSafeInteger(v)))) return { error: DAMAGED };
    if (t === "settings") {
      if (rows.length > 1) return { error: DAMAGED };
      continue;
    }
    const own = new Set(rows.map((r) => String(r.id).toLowerCase()));
    if (own.size !== rows.length || [...own].some((id) => !UUID.test(id))) return { error: DAMAGED };
    ids.set(t, own);
  }
  const data = tables as Tables;
  for (const t of EXPORT_TABLES)
    for (const [column, target] of Object.entries(LINKS[t] ?? {}))
      if (data[t].some((r) => r[column] != null && !ids.get(target)!.has(String(r[column]).toLowerCase()))) return { error: DAMAGED };
  if (EXPORT_TABLES.every((t) => t === "settings" || !data[t].length)) return { error: "This backup is empty." };
  return { backup: { exported_on, tables: data } };
}

/**
 * The rows for `userId`. In their own account the ids stay the same. In another account they get new ones,
 * because the old account may still have rows with those ids.
 */
export function rowsFor({ tables }: Backup, userId: string, newId: () => string = () => crypto.randomUUID()): Tables {
  const mine = EXPORT_TABLES.every((t) => tables[t].every((r) => r.user_id === userId));
  if (mine) return tables;
  const ids = new Map<string, string>();
  const swap = (id: unknown) => {
    const old = String(id).toLowerCase();
    if (!ids.has(old)) ids.set(old, newId());
    return ids.get(old)!;
  };
  return Object.fromEntries(
    EXPORT_TABLES.map((t) => [
      t,
      tables[t].map((r) => {
        const row: Row = { ...r, user_id: userId };
        for (const column of ["id", ...Object.keys(LINKS[t] ?? {})]) if (row[column] != null) row[column] = swap(row[column]);
        return row;
      }),
    ]),
  ) as Tables;
}

export type Summary = { wallets: number; balance: number; utangs: number; bills: number; transactions: number; latest: string | null };

/** What someone needs to see to know which copy is which. Hidden wallets are left out of the balance, like on Wallets. */
export function summarize(tables: Tables): Summary {
  return {
    wallets: tables.wallets.length,
    balance: tables.wallets.filter((w) => !w.archived).reduce((s, w) => s + Number(w.balance_centavos), 0),
    utangs: tables.utangs.length,
    bills: tables.bills.length + tables.credit_lines.length,
    transactions: tables.transactions.length,
    latest: tables.transactions.reduce<string | null>((d, t) => (d == null || String(t.occurred_on) > d ? String(t.occurred_on) : d), null),
  };
}

export const latestText = (s: Summary) => (s.latest ? formatDate(s.latest, true) : "None");
