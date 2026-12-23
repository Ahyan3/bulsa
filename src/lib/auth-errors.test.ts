import { test } from "node:test";
import assert from "node:assert/strict";
import { AUTH_ERRORS, authErrorKey, authErrorText, isAuthCode, openAppUrl } from "./auth-errors.ts";

test("Supabase errors map to plain ones", () => {
  assert.equal(authErrorKey({ name: "AuthPKCECodeVerifierMissingError", status: 400 }), "other_browser");
  assert.equal(authErrorKey({ code: "bad_code_verifier" }), "other_browser");
  assert.equal(authErrorKey({ code: "otp_expired" }), "expired");
  assert.equal(authErrorKey({ code: "otp_disabled", status: 422 }), "no_account");
  assert.equal(authErrorKey({ code: "invalid_credentials", status: 400 }), "bad_login");
  assert.equal(authErrorKey({ status: 429 }), "too_many");
  assert.equal(authErrorKey({}), "unknown");
});

test("text from the URL is never shown", () => {
  assert.equal(authErrorText("expired"), AUTH_ERRORS.expired);
  assert.equal(authErrorText("Call this number"), AUTH_ERRORS.unknown);
  assert.equal(authErrorText("toString"), AUTH_ERRORS.unknown);
});

test("only plain codes reach the app link", () => {
  assert.ok(isAuthCode("0b7f1c1e-1111-4222-8333-944445555666"));
  assert.ok(!isAuthCode("x;package=evil"));
  assert.ok(!isAuthCode(null));
  assert.equal(
    openAppUrl("a-1", "https://b.co"),
    "intent://auth/callback?code=a-1#Intent;scheme=bulsa;package=com.ahyan3.bulsa;S.browser_fallback_url=https%3A%2F%2Fb.co%2Flogin%3Ferror%3Dupdate_app;end",
  );
});
