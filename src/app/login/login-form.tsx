"use client";

import { useState } from "react";
import type { ActionState } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { sendMagicLink, signInWithPassword, signUp } from "./actions";

type Mode = "sign-in" | "sign-up";

/** `linkError`: why an emailed link failed, when one brought you here. `deleted`: right after deleting an account. */
export function LoginForm({ linkError, deleted }: { linkError?: string; deleted?: boolean }) {
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [tried, setTried] = useState(false);

  async function submit(prev: ActionState, fd: FormData): Promise<ActionState> {
    setTried(true);
    if (mode === "sign-in" && fd.get("with") !== "link") return signInWithPassword(prev, fd);
    const next = await (mode === "sign-up" ? signUp : sendMagicLink)(prev, fd);
    if (next?.ok) setSent(true);
    return next;
  }

  function show(next: Mode) {
    setTried(true); // An old link's error says nothing about the form it opens.
    setSent(false);
    setMode(next);
  }

  if (sent) {
    return (
      <div className="grid gap-4" role="status">
        <div className="grid gap-1">
          <p className="font-semibold">Check your email</p>
          <p className="break-words text-sm">
            We sent a {mode === "sign-up" ? "link to confirm your account" : "sign-in link"} to <b>{email.trim()}</b>. Tap
            the newest one on this device. If you asked for it in the Bulsa app, tap <b>Open Bulsa</b> on the page that
            opens.
          </p>
          <p className="text-xs text-muted-foreground">Not there after a minute? Look in Spam.</p>
        </div>
        <Button type="button" variant="outline" onClick={() => show("sign-in")}>
          Back to sign in
        </Button>
      </div>
    );
  }

  const emailField = (
    <Label>
      Email
      <Input
        name="email"
        type="email"
        autoComplete="email"
        required
        placeholder="you@email.com"
        defaultValue={email}
        onChange={(e) => setEmail(e.target.value)}
      />
    </Label>
  );

  if (mode === "sign-up") {
    return (
      <>
        <h2 className="mb-4 text-lg font-semibold">Create an account</h2>
        <ActionForm key="sign-up" action={submit} className="grid gap-4">
          {emailField}
          <Label>
            Password
            <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
            <span className="text-xs font-normal text-muted-foreground">At least 8 characters.</span>
          </Label>
          <SubmitButton pendingText="Please wait…">Create account</SubmitButton>
        </ActionForm>
        <Switch question="Already have an account?" label="Sign in" onClick={() => show("sign-in")} />
      </>
    );
  }

  return (
    <>
      {linkError && !tried && (
        <p role="alert" className="mb-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {linkError}
        </p>
      )}
      {deleted && !tried && (
        <p role="status" className="mb-4 rounded-md bg-muted p-3 text-sm">
          Your account and everything in it are deleted.
        </p>
      )}
      <ActionForm key="sign-in" action={submit} className="grid gap-4">
        {emailField}
        <Label>
          Password
          <Input name="password" type="password" autoComplete="current-password" />
        </Label>
        <SubmitButton pendingText="Please wait…">Sign in</SubmitButton>
        <SubmitButton variant="outline" name="with" value="link" pendingText="Please wait…">
          Email me a link instead
        </SubmitButton>
        <p className="text-xs text-muted-foreground">Forgot your password? Use the email link, then set a new one in Profile.</p>
      </ActionForm>
      <Switch question="New to Bulsa?" label="Create an account" onClick={() => show("sign-up")} />
    </>
  );
}

function Switch({ question, label, onClick }: { question: string; label: string; onClick: () => void }) {
  return (
    <p className="mt-4 border-t border-border pt-2 text-center text-sm text-muted-foreground">
      {question}{" "}
      <button type="button" onClick={onClick} className="min-h-11 font-medium text-primary underline">
        {label}
      </button>
    </p>
  );
}
