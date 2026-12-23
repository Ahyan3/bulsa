// Problems in plain words. Only a FormError's message is ever shown; anything else gets a generic line.
export class FormError extends Error {}

type DbError = { message: string; code?: string | null };

const OFFLINE = "Couldn't reach the server. Check your connection and try again.";
const SIGNED_OUT = "You've been signed out. Sign in again.";
const OLD_DATABASE = "Bulsa's database is missing its newest update. Run the newest setup script in Supabase, then try again.";
const GENERIC = "That didn't work. Check what you entered and try again.";

/** Turns a Supabase database error into something worth reading. */
export function dbErrorText(error: DbError): string {
  const code = error.code ?? "";
  // Raised by our own SQL functions, e.g. "amount is more than the balance owed".
  if (code === "P0001") return `${error.message.charAt(0).toUpperCase()}${error.message.slice(1)}.`;
  if (code === "23505") return "You already have one with that name.";
  if (code === "23514" || code === "22003") return "One of the values is too long or too big.";
  if (["PGRST202", "PGRST204", "PGRST205", "42703", "42883", "42P01"].includes(code)) return OLD_DATABASE;
  if (code === "42501" || code.startsWith("PGRST3")) return SIGNED_OUT;
  if (/fetch failed|network|timeout/i.test(error.message)) return OFFLINE;
  return GENERIC;
}

/** Turns a Supabase Auth error from saving a password into something worth reading. */
export function passwordErrorText(error: { code?: string | null; name?: string; status?: number }): string {
  if (error.code === "same_password") return "That's already your password. Pick a different one.";
  if (error.code === "weak_password") return "That password is too easy to guess. Try a longer one.";
  if (error.code === "reauthentication_needed") return "Sign out, sign in again, then set your password.";
  if (error.code === "session_not_found" || error.name === "AuthSessionMissingError") return SIGNED_OUT;
  if (error.status === 429) return "Too many tries. Wait a few minutes, then try again.";
  if (error.name === "AuthRetryableFetchError") return OFFLINE;
  return "Couldn't save the password. Try again.";
}

/**
 * Returns a query's data, or throws when it failed. Never treat a failed read as "no rows": that would show
 * a ₱0.00 balance or hide a due date.
 */
export function must<T>(res: { data: T; error: DbError | null }): T {
  if (res.error) {
    console.error("query failed", res.error.code, res.error.message);
    throw new FormError(dbErrorText(res.error));
  }
  return res.data;
}
