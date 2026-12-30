import { EXPENSE_CATEGORIES, type Transaction, type Wallet } from "@/lib/types";

/** A transaction with the names of what it was for. */
export type ActivityRow = Transaction & {
  installment: { seq: number; utang: { title: string; lender: { name: string } | null } | null } | null;
  credit_line: { name: string; lender: { name: string } | null } | null;
  bill: { name: string } | null;
  /** Spending on a pay-later app. */
  purchase: { utang: { lender: { name: string } | null } | null } | null;
};

export const ACTIVITY_COLUMNS =
  "id,wallet_id,to_wallet_id,type,amount_centavos,category,spend_as,installment_id,credit_line_id,bill_id,bill_due_date,purchase_id,occurred_on,note,installment:installments(seq,utang:utangs(title,lender:lenders(name))),credit_line:credit_lines(name,lender:lenders(name)),bill:bills(name),purchase:paylater_purchases(utang:utangs(lender:lenders(name)))";

const EMOJI = new Map(EXPENSE_CATEGORIES.map((c) => [c.name, c.emoji]));

export type ActivityIcon = { emoji: string } | { brand: string; cash?: boolean } | null;

/** Spending shows what it was for. Everything else shows where the money went or came from. */
export function activityIcon(t: ActivityRow, wallets: Map<string, Wallet>): ActivityIcon {
  if (t.type === "expense") return { emoji: EMOJI.get(t.category ?? "") ?? "✨" };
  if (t.category === "bill") return { brand: t.bill?.name ?? t.note ?? "Bill" };
  const lender = t.installment?.utang?.lender?.name ?? t.credit_line?.lender?.name;
  if (t.type === "payment" && lender) return { brand: lender };
  const w = wallets.get((t.type === "transfer" ? t.to_wallet_id : t.wallet_id) ?? "");
  return w ? { brand: w.name, cash: w.type === "cash" } : null;
}

/** The line people read, and the smaller one under it. */
export function activityText(t: ActivityRow, wallets: Map<string, Wallet>): { label: string; details: string } {
  const name = (id: string | null) => wallets.get(id ?? "")?.name;
  const isBill = t.type === "payment" && t.category === "bill";
  const label =
    t.type === "transfer"
      ? `${name(t.wallet_id) ?? "?"} → ${name(t.to_wallet_id) ?? "?"}`
      : t.type === "payment"
        ? isBill
          ? (t.bill?.name ?? t.note ?? "Bill")
          : (t.installment?.utang?.title ?? t.credit_line?.name ?? "Utang payment")
        : t.category === "allowance"
          ? (t.note ?? "Allowance")
          : t.category || (t.type === "income" ? "Income" : "Spending");
  const details = [
    // Spending on a pay-later app has the app instead of a wallet.
    t.type !== "transfer" &&
      (name(t.wallet_id) ?? t.purchase?.utang?.lender?.name ?? (isBill ? "Not from a wallet" : "Deleted wallet or lender")),
    t.type === "payment" && (isBill ? "Bill" : "Utang payment"),
    isBill && t.spend_as,
    t.category === "allowance" ? "Allowance" : !isBill && t.note,
  ].filter((d) => d && d !== label);
  return { label, details: details.join(" · ") };
}
