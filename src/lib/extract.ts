// What each form can be auto-filled with from a screenshot. Values are strings ready for inputs:
// amounts as "1234.50", dates as "YYYY-MM-DD". Keys match the form field names.

export type ExtractKind = "utang" | "credit_line" | "expense" | "wallet";

type Field = { description: string; type: "amount" | "date" | "text" | "integer" | "enum"; values?: string[] };

export const EXTRACT_FIELDS: Record<ExtractKind, Record<string, Field>> = {
  utang: {
    lender: { type: "text", description: "Lender or app name, e.g. BillEase, GGives, TikTok PayLater, TikTokLoan, SPayLater, JuanHand" },
    title: { type: "text", description: "Short name for what was bought or the loan, e.g. 'Earbuds order' or 'GLoan Dec'" },
    principal: { type: "amount", description: "Amount borrowed or item price before interest and fees. Lenders may label it 'Total loan amount'" },
    total: { type: "amount", description: "Total amount to repay including fees and interest. If the image doesn't show it but nothing has been paid yet, the remaining balance" },
    count: { type: "integer", description: "Number of installments" },
    frequency: { type: "enum", values: ["monthly", "15d", "30d"], description: "How often installments are due" },
    start_date: { type: "date", description: "Date the loan or purchase was made" },
    first_due_date: { type: "date", description: "Due date of the first unpaid installment" },
  },
  credit_line: {
    lender: { type: "text", description: "Lender or app name, e.g. GCredit, Maya Credit" },
    limit: { type: "amount", description: "Total credit limit" },
    balance: { type: "amount", description: "Outstanding balance owed" },
    min_due: { type: "amount", description: "Minimum amount due this period" },
    next_due_date: { type: "date", description: "Payment due date" },
  },
  expense: {
    amount: { type: "amount", description: "Total amount paid" },
    category: {
      type: "enum",
      values: ["Food", "Transport", "Load & internet", "School", "Shopping", "Bills", "Health", "Fun", "Other"],
      description: "Best spending category",
    },
    occurred_on: { type: "date", description: "Date of the payment" },
    note: { type: "text", description: "Merchant or short description, under 40 characters" },
  },
  wallet: {
    name: { type: "text", description: "Wallet or bank name, e.g. GCash, GoTyme, MariBank, RCBC, Maya" },
    balance: { type: "amount", description: "Current available balance" },
  },
};

export function toJsonSchema(kind: ExtractKind) {
  const fields = EXTRACT_FIELDS[kind];
  const properties: Record<string, unknown> = {};
  for (const [k, f] of Object.entries(fields)) {
    const base =
      f.type === "integer"
        ? { type: ["integer", "null"] }
        : f.type === "enum"
          ? { type: ["string", "null"], enum: [...(f.values ?? []), null] }
          : { type: ["string", "null"] };
    const hint =
      f.type === "amount" ? " Plain number in pesos with 2 decimals, no symbol or commas, e.g. 1234.50." : f.type === "date" ? " Format YYYY-MM-DD." : "";
    properties[k] = { ...base, description: f.description + hint };
  }
  return { type: "object", properties, required: Object.keys(fields), additionalProperties: false } as const;
}

/** Keep only well-formed values so bad model output never lands in a form. */
export function cleanExtracted(kind: ExtractKind, raw: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, f] of Object.entries(EXTRACT_FIELDS[kind])) {
    const v = raw?.[k];
    if (v == null || v === "") continue;
    const s = String(v).trim();
    if (f.type === "amount") {
      const n = s.replace(/[₱,\s]/g, "");
      if (/^\d+(\.\d{1,2})?$/.test(n)) out[k] = n;
    } else if (f.type === "date") {
      if (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))) out[k] = s;
    } else if (f.type === "integer") {
      const n = Number(s);
      if (Number.isInteger(n) && n >= 1 && n <= 120) out[k] = String(n);
    } else if (f.type === "enum") {
      if (f.values?.includes(s)) out[k] = s;
    } else {
      out[k] = s.slice(0, 100);
    }
  }
  return out;
}
