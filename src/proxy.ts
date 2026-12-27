import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// /api/reminders checks its own key: Vercel opens it, with nobody signed in.
const PUBLIC_PATHS = ["/login", "/auth", "/api/reminders"];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
        },
      },
    },
  );

  const { data, error } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

  // Supabase is down, which isn't the same as signed out. Going to sign-in would delete the offline copies;
  // a server error makes sw.js show them instead.
  if (!signedIn && !isPublic && error?.name === "AuthRetryableFetchError") {
    return new NextResponse("Bulsa can't reach its database right now. Your data is safe. Try again in a few minutes.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8", "retry-after": "30", "cache-control": "no-store" },
    });
  }
  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone();
    // Supabase sends sign-in links to the Site URL when the callback address isn't allow-listed.
    if (path === "/" && (url.searchParams.has("code") || url.searchParams.has("error_code"))) {
      url.pathname = "/auth/callback";
      return NextResponse.redirect(url);
    }
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (signedIn && path === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
