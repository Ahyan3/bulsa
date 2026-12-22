import { Suspense } from "react";
import { sendMagicLink, signInWithPassword } from "./actions";
import { authErrorText } from "@/lib/auth-errors";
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
            Check <b>{sent}</b> for a sign-in link and tap it on this device. If you asked for it in the Bulsa app, tap{" "}
            <b>Open Bulsa</b> on the page that opens.
          </p>
        ) : (
          <form action={signInWithPassword} className="grid gap-4">
            <Label>
              Email
              <Input name="email" type="email" autoComplete="email" required placeholder="you@email.com" />
            </Label>
            <Label>
              Password
              <Input name="password" type="password" autoComplete="current-password" />
            </Label>
            <SubmitButton pendingText="Please wait…">Sign in</SubmitButton>
            <SubmitButton variant="outline" formAction={sendMagicLink} pendingText="Please wait…">
              Email me a link instead
            </SubmitButton>
            <p className="text-xs text-muted-foreground">
              No password yet? Use the email link once, then set one in Profile.
            </p>
          </form>
        )}
        {error && <p className="mt-3 text-sm text-destructive">{authErrorText(error)}</p>}
      </Card>
    </main>
  );
}
