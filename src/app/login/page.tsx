import { Suspense } from "react";
import { authErrorText } from "@/lib/auth-errors";
import { ClearSaved } from "@/components/connection";
import { Card } from "@/components/ui/card";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

type SP = Promise<{ error?: string }>;

export default function LoginPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense>
      <Login searchParams={searchParams} />
    </Suspense>
  );
}

async function Login({ searchParams }: { searchParams: SP }) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <ClearSaved />
      <div className="text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" width={56} height={56} className="mx-auto mb-3" />
        <h1 className="text-3xl font-bold tracking-tight">Bulsa</h1>
        <p className="text-sm text-muted-foreground">Utang and allowance, in one pocket.</p>
      </div>
      <Card>
        <LoginForm linkError={error ? authErrorText(error) : undefined} />
      </Card>
    </main>
  );
}
