// Available credit per lender = limit the app shows − what you still owe that lender.
export type LenderCredit = { id: string; name: string; kind: string; credit_limit_centavos: number | null };
type UtangOwed = { lender_id: string; installments: { amount_centavos: number; status: string }[] };
type Line = { lender_id: string; limit_centavos: number; balance_centavos: number };

export type LenderAvailability = {
  id: string;
  name: string;
  limit: number | null;
  used: number;
  available: number | null;
};

export function availableCredit(lenders: LenderCredit[], utangs: UtangOwed[], lines: Line[]) {
  const owed = new Map<string, number>();
  for (const u of utangs) {
    const left = u.installments.filter((i) => i.status !== "paid").reduce((s, i) => s + i.amount_centavos, 0);
    owed.set(u.lender_id, (owed.get(u.lender_id) ?? 0) + left);
  }
  const lineLimit = new Map<string, number>();
  for (const c of lines) {
    owed.set(c.lender_id, (owed.get(c.lender_id) ?? 0) + c.balance_centavos);
    lineLimit.set(c.lender_id, (lineLimit.get(c.lender_id) ?? 0) + c.limit_centavos);
  }
  const rows: LenderAvailability[] = lenders.map((l) => {
    // A lender's own limit wins; otherwise use its credit lines' limits.
    const limit = l.credit_limit_centavos ?? (lineLimit.has(l.id) ? lineLimit.get(l.id)! : null);
    const used = owed.get(l.id) ?? 0;
    return { id: l.id, name: l.name, limit, used, available: limit == null ? null : Math.max(limit - used, 0) };
  });
  const tracked = rows.filter((r) => r.limit != null);
  return {
    rows,
    tracked: tracked.length,
    limit: tracked.reduce((s, r) => s + (r.limit ?? 0), 0),
    used: tracked.reduce((s, r) => s + r.used, 0),
    available: tracked.reduce((s, r) => s + (r.available ?? 0), 0),
  };
}

/** Lenders you owe right now: an unpaid installment or a credit line balance. */
export function lendersOwed(utangs: UtangOwed[], lines: Line[]): Set<string> {
  return new Set([
    ...utangs.filter((u) => u.installments.some((i) => i.status !== "paid")).map((u) => u.lender_id),
    ...lines.filter((c) => c.balance_centavos > 0).map((c) => c.lender_id),
  ]);
}

/** Paid part of every loan and installment plan, finished ones included, so the number never drops when one ends. */
export function paidBack(utangs: { installments: { amount_centavos: number; status: string }[] }[]) {
  const all = utangs.flatMap((u) => u.installments);
  const total = all.reduce((s, i) => s + i.amount_centavos, 0);
  const paid = all.filter((i) => i.status === "paid").reduce((s, i) => s + i.amount_centavos, 0);
  // Rounded down, so 100% only shows when nothing is left.
  return { total, paid, percent: total > 0 ? Math.floor((paid / total) * 100) : 0 };
}
