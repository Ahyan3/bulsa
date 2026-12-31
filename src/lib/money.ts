// Money is always integer centavos. Never store or add floats.

/** 123450 -> "₱1,234.50" */
export function formatPeso(centavos: number): string {
  const neg = centavos < 0;
  const abs = Math.abs(Math.trunc(centavos));
  const pesos = Math.trunc(abs / 100);
  const cents = abs % 100;
  const whole = pesos.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}₱${whole}.${cents.toString().padStart(2, "0")}`;
}

/** "₱1,234.5" -> 123450. Parsed as text so no float rounding. Returns null if invalid. */
export function parsePeso(input: string | null | undefined): number | null {
  if (input == null) return null;
  const s = String(input).replace(/[₱,\s]/g, "");
  const m = /^(-)?(\d+)(?:\.(\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const pesos = Number(m[2]);
  const cents = Number((m[3] ?? "").padEnd(2, "0"));
  const value = pesos * 100 + cents;
  if (!Number.isSafeInteger(value)) return null;
  return m[1] ? -value : value;
}

/** 123450 -> "1234.50" for prefilling inputs */
export function centavosToInput(centavos: number): string {
  const neg = centavos < 0;
  const abs = Math.abs(centavos);
  return `${neg ? "-" : ""}${Math.trunc(abs / 100)}.${(abs % 100).toString().padStart(2, "0")}`;
}

/** Short form for chart labels: 1599500 -> "₱16.0k", 85000 -> "₱850" */
export function shortPeso(centavos: number): string {
  const pesos = Math.round(Math.abs(centavos) / 100);
  const text = pesos < 10_000 ? pesos.toLocaleString("en-US") : pesos < 1_000_000 ? `${(pesos / 1000).toFixed(1)}k` : `${(pesos / 1_000_000).toFixed(1)}M`;
  return `${centavos < 0 ? "-" : ""}₱${text}`;
}

/** Highest to lowest. Equal ones keep their order. */
export const byBalance = <T extends { balance_centavos: number }>(wallets: T[]) => [...wallets].sort((a, b) => b.balance_centavos - a.balance_centavos);
