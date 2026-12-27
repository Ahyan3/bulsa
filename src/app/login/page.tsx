import { Suspense } from "react";
import { authErrorText } from "@/lib/auth-errors";
import { ClearSaved } from "@/components/connection";
import { Logo } from "@/components/logo";
import { Card } from "@/components/ui/card";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

type SP = Promise<{ error?: string; deleted?: string }>;

export default function LoginPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense>
      <Login searchParams={searchParams} />
    </Suspense>
  );
}

async function Login({ searchParams }: { searchParams: SP }) {
  const { error, deleted } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6 lg:grid lg:max-w-none lg:grid-cols-2 lg:gap-0 lg:p-0">
      <ClearSaved />
      <div className="text-center lg:flex lg:flex-col lg:justify-center lg:bg-[#0f766e] lg:p-16 lg:text-left lg:text-white">
        <h1>
          <Logo className="mx-auto mb-4 h-16 lg:mx-0 lg:mb-6 lg:h-28" pocket="fill-primary lg:fill-white" coin="fill-coin lg:fill-[#ffc14d]" />
        </h1>
        <p className="text-sm text-muted-foreground lg:text-xl lg:text-white">Utang and allowance, in one pocket.</p>
      </div>
      <Card className="lg:w-96 lg:place-self-center lg:p-6">
        <LoginForm linkError={error ? authErrorText(error) : undefined} deleted={deleted === "1"} />
      </Card>
    </main>
  );
}
