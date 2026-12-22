"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authErrorKey } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/server";

const EMAIL_RE = /^\S+@\S+\.\S+$/;

export async function signInWithPassword(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!EMAIL_RE.test(email)) redirect("/login?error=email");
  if (!password) redirect("/login?error=no_password");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect(`/login?error=${authErrorKey(error)}`);
  redirect("/");
}

export async function sendMagicLink(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (!EMAIL_RE.test(email)) redirect("/login?error=email");

  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) redirect(`/login?error=${authErrorKey(error)}`);
  redirect(`/login?sent=${encodeURIComponent(email)}`);
}
