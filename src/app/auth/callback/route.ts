import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { authErrorKey, isAuthCode, type AuthErrorKey } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/server";

// Handles both PKCE (?code=) and token-hash (?token_hash=&type=) magic links.
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const supabase = await createClient();

  let failed: AuthErrorKey | null = null;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) failed = authErrorKey(error);
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) failed = authErrorKey(error);
  } else {
    failed = authErrorKey({ code: url.searchParams.get("error_code") });
  }

  if (!failed) return NextResponse.redirect(new URL("/", url.origin));

  // The Bulsa app asked for this link, but the email opened it in a browser. The code is still unused and only
  // the app holds its other half, so let the app finish.
  const agent = request.headers.get("user-agent") ?? "";
  if (failed === "other_browser" && isAuthCode(code) && agent.includes("Android") && !agent.includes("BulsaApp/")) {
    return NextResponse.redirect(new URL(`/login/finish?code=${code}`, url.origin));
  }
  return NextResponse.redirect(new URL(`/login?error=${failed}`, url.origin));
}
