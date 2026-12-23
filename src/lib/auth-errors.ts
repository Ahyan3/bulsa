// Sign-in problems in plain words. The URL carries only the key, so a link can't put its own text on the page.
export const AUTH_ERRORS = {
  email: "Enter a valid email.",
  no_password: "Enter your password, or tap Email me a link instead.",
  bad_login: "Wrong email or password. If you haven't set a password yet, use the email link.",
  no_account: "No Bulsa account uses that email. Check the spelling.",
  expired: "That link has expired or was already used. Ask for a new one below.",
  other_browser: "That link was asked for somewhere else. Ask for a new one here, then open it in this same browser or app.",
  too_many: "Too many tries. Wait a few minutes, then try again.",
  update_app: "Install the newest Bulsa app to finish there, or ask for a new link below.",
  offline: "Couldn't reach the sign-in service. Check your connection and try again.",
  unknown: "Sign-in didn't work. Ask for a new link below.",
} as const;

export type AuthErrorKey = keyof typeof AUTH_ERRORS;

export function authErrorText(key: string): string {
  return Object.hasOwn(AUTH_ERRORS, key) ? AUTH_ERRORS[key as AuthErrorKey] : AUTH_ERRORS.unknown;
}

/** Maps a Supabase Auth error (its code, or its name when there is no code) to one of ours. */
export function authErrorKey(error: { code?: string | null; name?: string; status?: number }): AuthErrorKey {
  switch (error.code) {
    case "invalid_credentials":
      return "bad_login";
    case "otp_disabled":
    case "signup_disabled":
      return "no_account";
    case "otp_expired":
    case "flow_state_expired":
    case "flow_state_not_found":
      return "expired";
    case "bad_code_verifier":
    case "pkce_code_verifier_not_found":
      return "other_browser";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "too_many";
    case "email_address_invalid":
    case "validation_failed":
      return "email";
  }
  if (error.name === "AuthPKCECodeVerifierMissingError") return "other_browser";
  if (error.name === "AuthRetryableFetchError") return "offline";
  if (error.status === 429) return "too_many";
  return "unknown";
}

/** One-time codes are UUID-like. Anything else is not passed on. */
export const isAuthCode = (code: string | null | undefined): code is string => /^[\w-]{1,128}$/.test(code ?? "");

/** Android link that opens the installed Bulsa app, and only that app, to finish signing in. */
export function openAppUrl(code: string, origin: string): string {
  const fallback = encodeURIComponent(`${origin}/login?error=update_app`);
  return `intent://auth/callback?code=${code}#Intent;scheme=bulsa;package=com.ahyan3.bulsa;S.browser_fallback_url=${fallback};end`;
}
