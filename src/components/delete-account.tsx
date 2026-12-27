"use client";

import { deleteAccount } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { FormDialog } from "@/components/modal";
import { SubmitButton } from "@/components/submit-button";
import { Input, Label } from "@/components/ui/input";

export function DeleteAccount({ email }: { email: string }) {
  return (
    <FormDialog label="Delete my account" variant="link" className="mx-auto min-h-11 text-muted-foreground">
      <ActionForm action={deleteAccount} className="grid gap-4">
        <div className="grid gap-2 text-sm">
          <p>
            This deletes your login and <b>everything</b> in Bulsa: wallets, utang, bills, allowances and all activity.
          </p>
          <p>
            It can&apos;t be undone. To keep a copy, close this and tap <b>Download my data</b> first. In the Android app, open Bulsa in Chrome for that.
          </p>
        </div>
        <Label>
          <span className="break-words font-normal">Type <b>{email}</b> to confirm</span>
          <Input name="email" type="email" autoComplete="off" autoCapitalize="none" required />
        </Label>
        <SubmitButton variant="destructive" pendingText="Deleting…">Delete my account for good</SubmitButton>
      </ActionForm>
    </FormDialog>
  );
}
