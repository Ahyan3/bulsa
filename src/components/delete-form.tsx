"use client";

import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";

/** What a Delete button under a swiped card opens: says what goes away, then deletes on the second tap. */
export function DeleteForm({
  action,
  id,
  success,
  button,
  children,
}: {
  action: React.ComponentProps<typeof ActionForm>["action"];
  id: string;
  success?: string;
  button: string;
  children: React.ReactNode;
}) {
  return (
    <ActionForm action={action} success={success} className="grid gap-4">
      <input type="hidden" name="id" value={id} />
      <p className="text-sm text-muted-foreground">{children}</p>
      {/* A double tap on Delete can land here too. Only a tap of its own counts. */}
      <SubmitButton variant="destructive" pendingText="Deleting…" onClick={(e) => e.detail > 1 && e.preventDefault()}>
        {button}
      </SubmitButton>
    </ActionForm>
  );
}
