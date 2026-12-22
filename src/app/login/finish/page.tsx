import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { isAuthCode, openAppUrl } from "@/lib/auth-errors";

type SP = Promise<{ code?: string }>;

export default function FinishPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense>
      <Finish searchParams={searchParams} />
    </Suspense>
  );
}

async function Finish({ searchParams }: { searchParams: SP }) {
  const { code } = await searchParams;
  if (!isAuthCode(code)) redirect("/login?error=unknown");
  const h = await headers();
  const host = h.get("host") ?? "";
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${host}`;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-center text-3xl font-bold tracking-tight">Almost there</h1>
      <Card className="grid gap-4">
        <p className="text-sm">You asked for this link in the Bulsa app. Tap below to finish signing in there.</p>
        <a href={openAppUrl(code, origin)} className={buttonVariants({ size: "lg" })}>
          Open Bulsa
        </a>
        <p className="text-xs text-muted-foreground">
          Not using the app?{" "}
          <Link href="/login" className="text-primary underline">
            Ask for a new link here
          </Link>
          , then open it in this same browser.
        </p>
      </Card>
    </main>
  );
}
