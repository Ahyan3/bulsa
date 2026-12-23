"use client";

import { startTransition, useActionState, useRef } from "react";
import { unstable_rethrow } from "next/navigation";
import type { ActionState } from "@/app/(app)/actions";
import { toast } from "@/components/toast";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

/** A form bound to a server action. Shows the action's error under the form and keeps what was typed. */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
  success,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  /** Short message shown once it saves. */
  success?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const busy = useRef(false);

  const [state, dispatch] = useActionState<ActionState, FormData>(async (prev, fd) => {
    try {
      const next = await action(prev, fd);
      if (next?.ok) {
        if (resetOnSuccess) ref.current?.reset();
        ref.current?.closest<HTMLDialogElement>("dialog:not([data-stay])")?.close();
        const message = next.toast ?? success;
        if (message) toast(message);
      }
      return next;
    } catch (e) {
      unstable_rethrow(e); // redirects
      return { error: "The connection dropped. Check if this was saved before you try again." };
    } finally {
      busy.current = false;
    }
  }, undefined);

  // React clears a form after its action runs, even when the action returns an error. Submitting by hand
  // keeps the typed values, and the busy flag stops a double tap from paying twice.
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => dispatch(fd));
  }

  return (
    <form ref={ref} action={dispatch} onSubmit={onSubmit}>
      <div className={className}>{children}</div>
      {state?.error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}
