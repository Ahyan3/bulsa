"use client";

import { setPassword } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { Input, Label } from "@/components/ui/input";

export function PasswordForm({ email }: { email: string }) {
  return (
    <ActionForm action={setPassword} className="grid gap-3" resetOnSuccess success="Password saved">
      {/* Lets password managers save the login under the right account. */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <Label>
        New password
        <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Label>
      <Label>
        Repeat it
        <Input name="confirm" type="password" autoComplete="new-password" minLength={8} required />
      </Label>
      <SubmitButton variant="outline">Save password</SubmitButton>
    </ActionForm>
  );
}
