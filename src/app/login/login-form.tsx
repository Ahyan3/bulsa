"use client";

import { useState } from "react";
import type { ActionState } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { sendMagicLink, signInWithPassword } from "./actions";

/** `linkError`: why an emailed link failed, when one brought you here. */
export function LoginForm({ linkError }: { linkError?: string }) {
  const [sent, setSent] = useState<string | null>(null);
  const [tried, setTried] = useState(false);

  async function submit(prev: ActionState, fd: FormData): Promise<ActionState> {
    setTried(true);
    if (fd.get("with") !== "link") return signInWithPassword(prev, fd);
    const next = await sendMagicLink(prev, fd);
    if (next?.ok) setSent(String(fd.get("email")).trim());
    return next;
  }

  if (sent) {
    return (
      <div className="grid gap-4" role="status">
        <div className="grid gap-1">
          <p className="font-semibold">Check your email</p>
          <p className="break-words text-sm">
            We sent a sign-in link to <b>{sent}</b>. Tap the newest one on this device. If you asked for it in the Bulsa
            app, tap <b>Open Bulsa</b> on the page that opens.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={() => setSent(null)}>
          Back to sign in
        </Button>
      </div>
    );
  }

  return (
    <>
      {linkError && !tried && (
        <p role="alert" className="mb-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {linkError}
        </p>
      )}
      <ActionForm action={submit} className="grid gap-4">
        <Label>
          Email
          <Input name="email" type="email" autoComplete="email" required placeholder="you@email.com" />
        </Label>
        <Label>
          Password
          <Input name="password" type="password" autoComplete="current-password" />
        </Label>
        <SubmitButton pendingText="Please wait…">Sign in</SubmitButton>
        <SubmitButton variant="outline" name="with" value="link" pendingText="Please wait…">
          Email me a link instead
        </SubmitButton>
        <p className="text-xs text-muted-foreground">No password yet? Use the email link once, then set one in Profile.</p>
      </ActionForm>
    </>
  );
}
