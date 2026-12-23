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
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6 lg:grid lg:max-w-none lg:grid-cols-2 lg:gap-0 lg:p-0">
      <ClearSaved />
      <div className="text-center lg:flex lg:flex-col lg:justify-center lg:bg-[#0f766e] lg:p-16 lg:text-left lg:text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" width={56} height={56} className="mx-auto mb-3 lg:mx-0 lg:mb-6 lg:h-20 lg:w-20" />
        <h1 className="text-3xl font-bold tracking-tight lg:text-6xl">Bulsa</h1>
        <p className="text-sm text-muted-foreground lg:mt-2 lg:text-xl lg:text-white">Utang and allowance, in one pocket.</p>
      </div>
      <Card className="lg:w-96 lg:place-self-center lg:p-6">
        <LoginForm linkError={error ? authErrorText(error) : undefined} />
      </Card>
    </main>
  );
}
