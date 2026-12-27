"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionState } from "@/app/(app)/actions";
import { AUTH_ERRORS, authErrorKey, authErrorText, sendErrorKey } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/server";

const EMAIL_RE = /^\S+@\S+\.\S+$/;

export async function signInWithPassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!EMAIL_RE.test(email)) return { error: AUTH_ERRORS.email };
  if (!password) return { error: AUTH_ERRORS.no_password };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: authErrorText(authErrorKey(error)) };
  redirect("/");
}

/** Where the emailed links come back to. */
async function callbackUrl() {
  const h = await headers();
  return `${h.get("origin") ?? `https://${h.get("host")}`}/auth/callback`;
}

export async function signUp(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!EMAIL_RE.test(email)) return { error: AUTH_ERRORS.email };
  if (password.length < 8) return { error: AUTH_ERRORS.short_password };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: await callbackUrl() },
  });
  if (error) return { error: authErrorText(sendErrorKey(error)) };
  // For an email that already has an account, Supabase sends nothing and answers with a made-up user that has
  // no identities.
  if (data.user && !data.user.identities?.length) return { error: AUTH_ERRORS.has_account };
  // Only when "Confirm email" is off in Supabase.
  if (data.session) redirect("/");
  return { ok: Date.now() };
}

export async function sendMagicLink(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!EMAIL_RE.test(email)) return { error: AUTH_ERRORS.email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    // Without this, a typo in the email makes a new, empty account. Accounts are made only in signUp.
    options: { emailRedirectTo: await callbackUrl(), shouldCreateUser: false },
  });
  if (error) return { error: authErrorText(sendErrorKey(error)) };
  return { ok: Date.now() };
}
