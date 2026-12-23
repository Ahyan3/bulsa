/** Every table with something the person typed in. saved_requests is only for telling retries apart. */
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
