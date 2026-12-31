export type WalletType = "ewallet" | "bank" | "cash";
export type LenderKind = "bnpl" | "cash_loan" | "credit_line";
export type Frequency = "15d" | "30d" | "monthly";

export type Wallet = {
  id: string;
  name: string;
  type: WalletType;
  balance_centavos: number;
  archived: boolean;
};

export type Lender = { id: string; name: string; kind: LenderKind; credit_limit_centavos?: number | null };

export type Utang = {
  id: string;
  lender_id: string;
  title: string;
  principal_centavos: number;
  total_payable_centavos: number;
  installment_count: number;
  frequency: Frequency;
  start_date: string;
  first_due_date: string;
  status: "active" | "paid_off";
  /** One bill a month for this lender: each installment is one month, the sum of everything bought or borrowed. */
  monthly_bills: boolean;
};

/** Something bought with a pay-later app, or a loan. Its share is already inside the monthly bills. */
export type Purchase = {
  id: string;
  title: string;
  /** The price, or the cash received from a loan. */
  amount_centavos: number;
  total_centavos: number;
  months: number;
  first_due_date: string;
};

export type Installment = {
  id: string;
  utang_id: string;
  seq: number;
  due_date: string;
  /** The whole amount to pay, late fee included. */
  amount_centavos: number;
  late_fee_centavos?: number;
  paid_at: string | null;
  paid_from_wallet_id: string | null;
  status: "upcoming" | "paid";
};

export type Allowance = {
  id: string;
  wallet_id: string;
  name: string;
  amount_centavos: number;
  schedule_days: number[];
  next_date: string;
  /** What paydays from `next_amount_from` on pay, when a pay change is planned. */
  next_amount_centavos: number | null;
  next_amount_from: string | null;
};

export const DEFAULT_LENDERS: { name: string; kind: LenderKind }[] = [
  { name: "TikTok Shop PayLater", kind: "bnpl" },
  { name: "TikTokLoan", kind: "cash_loan" },
  { name: "SPayLater", kind: "bnpl" },
  { name: "GCash GLoan", kind: "cash_loan" },
  { name: "GCash GGives", kind: "bnpl" },
  { name: "GCash GCredit", kind: "credit_line" },
  { name: "Maya Credit", kind: "credit_line" },
  { name: "Maya Easy Credit", kind: "cash_loan" },
  { name: "JuanHand", kind: "cash_loan" },
  { name: "BillEase", kind: "bnpl" },
  { name: "Mr. Cash", kind: "cash_loan" },
];

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  "15d": "Every 15 days",
  "30d": "Every 30 days",
  monthly: "Monthly",
};

export const WALLET_TYPE_LABEL: Record<WalletType, string> = {
  ewallet: "E-wallet",
  bank: "Bank",
  cash: "Cash",
};

export type CreditLine = {
  id: string;
  lender_id: string;
  name: string;
  limit_centavos: number;
  balance_centavos: number;
  min_due_centavos: number;
  due_day: number;
  next_due_date: string;
  archived: boolean;
};

/** Something paid on repeat. `next_due_date` is the next unpaid one; `payments_total` null means no end. */
export type Bill = {
  id: string;
  name: string;
  amount_centavos: number;
  interval_months: number;
  /** Set for a bill every so many days, like 15-day load. It counts from the day it was paid, not from the due date. */
  interval_days?: number | null;
  due_day: number;
  next_due_date: string;
  payments_total: number | null;
  payments_made: number;
  /** The spending category its payments count under. Null: just a bill. */
  spend_as?: string | null;
};

export type TxType = "income" | "expense" | "payment" | "transfer";

export type Transaction = {
  id: string;
  wallet_id: string | null;
  to_wallet_id: string | null;
  type: TxType;
  amount_centavos: number;
  category: string | null;
  /** A bill payment that counts as spending, and under which category. */
  spend_as?: string | null;
  installment_id: string | null;
  credit_line_id: string | null;
  bill_id: string | null;
  bill_due_date: string | null;
  purchase_id: string | null;
  occurred_on: string;
  note: string | null;
};

export const EXPENSE_CATEGORIES = [
  { name: "Food", emoji: "🍚" },
  { name: "Transport", emoji: "🚌" },
  { name: "Load & internet", emoji: "📶" },
  { name: "School", emoji: "🎒" },
  { name: "Shopping", emoji: "🛍️" },
  { name: "Bills", emoji: "🧾" },
  { name: "Health", emoji: "💊" },
  { name: "Fun", emoji: "🎮" },
  { name: "Other", emoji: "✨" },
];

/** Answer to what a lower balance was for, when it wasn't spending. */
export const FIX_ONLY = "fix";

/** What the pop-up says after something is saved. `party` adds confetti, `failed` shows a warning sign. */
export type ToastMessage = { text: string; detail?: string; party?: boolean; failed?: boolean; undo?: ReceivedPay };

/** A payday just received: the schedule, its income in Activity, and the dates before and after. */
export type ReceivedPay = { allowance: string; transaction: string; from: string; to: string };
