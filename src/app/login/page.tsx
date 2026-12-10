import { Suspense } from "react";
import { sendMagicLink } from "./actions";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { SubmitButton } from "@/components/submit-button";

type SP = Promise<{ sent?: string; error?: string }>;

export default function LoginPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense>
      <Login searchParams={searchParams} />
    </Suspense>
  );
}

async function Login({ searchParams }: { searchParams: SP }) {
  const { sent, error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold tracking-tight">Bulsa</h1>
        <p className="text-sm text-muted-foreground">Utang and allowance, in one pocket.</p>
      </div>
      <Card>
        {sent ? (
          <p className="text-sm">
            Check <b>{sent}</b> for a sign-in link. Open it on this device.
          </p>
        ) : (
          <form action={sendMagicLink} className="grid gap-4">
            <Label>
              Email
              <Input name="email" type="email" autoComplete="email" required placeholder="you@email.com" />
            </Label>
            <SubmitButton pendingText="Sending…">Email me a sign-in link</SubmitButton>
          </form>
        )}
        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      </Card>
    </main>
  );
}
