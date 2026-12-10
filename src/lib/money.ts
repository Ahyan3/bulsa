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
