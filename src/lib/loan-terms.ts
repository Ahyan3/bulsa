// What each lender publishes about its own fees, checked by hand on RATES_CHECKED. Nothing here is fetched.
// These are ranges: the real offer depends on the borrower, so your own loans and quotes win (see suggest.ts).
export const RATES_CHECKED = "2026-12-23";

export type Shop = "shopee" | "tiktok" | "gcash";

/** Percent figures as the lender states them. */
export type PublishedCost = {
  /** flat: percent of the amount borrowed, every month. balance: percent of what is still owed. */
  method: "flat" | "balance";
  monthly: [low: number, high: number];
  /** One-time fee added to what you repay. */
  added: [low: number, high: number];
};

export type LoanTerms = {
  match: RegExp;
  /** Can become money in your wallet or bank. */
  cash: boolean;
  /** Shop-only credit, and where it works. */
  shop?: Shop;
  /** Months you can repay over. Missing: the lender doesn't say, so any is assumed. */
  months?: number[];
  min?: number;
  /** Percent kept by the lender before you get the money. */
  upfront?: [low: number, high: number];
  cost?: PublishedCost;
  /**
   * Lending company under the SEC cap, whose published figures are missing or too low to rely on.
   * The cap is then used as the high end.
   */
  capped?: boolean;
  /** Plain-words version of the figures, shown with the source. */
  says: string;
  source?: string;
};

/**
 * SEC Memorandum Circular 14, s. 2025: interest plus fees up to 12% a month, for unsecured loans of
 * ₱10,000 or less over 4 months or less, from April 1, 2026.
 * https://elegal.ph/sec-recalibrates-ceilings-of-interest-rates-and-other-fees-charged-by-financing-and-lending-companies/
 */
export const SEC_CAP = { monthly: 12, maxPrincipal: 1_000_000, maxMonths: 4 };

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

// Names are matched in lowercase with punctuation turned into spaces, first match wins.
export const LOAN_TERMS: LoanTerms[] = [
  {
    match: /\bbill ?ease\b/,
    cash: true,
    months: [2, 3, 6, 12],
    min: 50_000,
    // Low end is the cash loan example in its app listing; high end is the most either page allows.
    cost: { method: "flat", monthly: [3.49, 5], added: [3.5, 10] },
    says: "Up to 3.49% a month in its app listing, up to 5% on its website, plus a service charge of up to 10%.",
    source: "https://apps.apple.com/ph/app/billease/id1484485168",
  },
  {
    match: /\bg ?loan\b/,
    cash: true,
    months: range(1, 24),
    min: 50_000,
    upfront: [3, 5],
    cost: { method: "balance", monthly: [1.59, 6.99], added: [0, 0] },
    says: "1.59% to 6.99% a month, plus a 3% to 5% processing fee taken out of the money you get.",
    source: "https://help.gcash.com/hc/en-us/articles/6145865592985-GLoan-fees-and-interest-rate",
  },
  {
    match: /\bg ?gives\b/,
    cash: false,
    shop: "gcash",
    cost: { method: "balance", monthly: [0, 5.49], added: [0, 0] },
    says: "0% to 5.49% a month. For purchases, not cash.",
    source: "https://help.gcash.com/hc/en-us/articles/4409088901017-GGives-fees-and-interest-rates",
  },
  {
    match: /\bg ?credit\b/,
    cash: false,
    shop: "gcash",
    cost: { method: "balance", monthly: [5, 7], added: [0, 0] },
    says: "5% to 7% a month, counted by day. For purchases, not cash.",
    source: "https://gcash.com/terms-and-conditions/fees",
  },
  {
    match: /\bmaya\b/,
    cash: true,
    months: [1],
    min: 20_000,
    // The page gives "as low as 3.99%" and computes a sample at 5%. Documentary stamp tax is ₱0.62 per ₱1,000.
    cost: { method: "flat", monthly: [0, 0], added: [4.06, 5.07] },
    says: "One service fee, from 3.99% (its sample uses 5%), plus a small tax. All of it is due in about a month.",
    source: "https://www.mayabank.ph/credit/",
  },
  {
    match: /\bjuan ?hand\b/,
    cash: true,
    months: range(3, 6),
    min: 200_000,
    cost: { method: "flat", monthly: [1, 1], added: [0, 0] },
    capped: true,
    says: "Its app listing shows 12% a year, but real offers can cost far more.",
    source: "https://apps.apple.com/ph/app/id1515880756",
  },
  {
    match: /\bmr ?cash\b/,
    cash: true,
    months: [3, 4],
    min: 150_000,
    upfront: [10, 10],
    cost: { method: "flat", monthly: [1, 1], added: [0, 0] },
    capped: true,
    says: "Its app listing shows 12% a year plus a 10% fee taken out of the money you get. Real offers can cost more.",
    source: "https://apps.apple.com/ph/app/mr-cash/id6462672453",
  },
  {
    match: /\bs ?pay ?later\b|\bshopee\b/,
    cash: false,
    shop: "shopee",
    months: [3, 6, 12],
    cost: { method: "flat", monthly: [0, 3.95], added: [0, 7] },
    says: "Up to 3.95% a month plus a processing fee of up to 7%. Shopee orders only.",
    source: "https://help.shopee.ph/portal/4/article/80986",
  },
  {
    match: /\btik ?tok ?loan\b/,
    cash: true,
    capped: true,
    says: "No published rate found.",
  },
  {
    match: /\btik ?tok\b/,
    cash: false,
    shop: "tiktok",
    says: "No published rate found. TikTok Shop orders only.",
  },
];

export function termsFor(name: string): LoanTerms | null {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return LOAN_TERMS.find((t) => t.match.test(s)) ?? null;
}
