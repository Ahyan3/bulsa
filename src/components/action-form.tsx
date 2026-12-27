"use client";

import { startTransition, useActionState, useRef } from "react";
import { unstable_rethrow } from "next/navigation";
import type { ActionState } from "@/app/(app)/actions";
import { NeedsInternet } from "@/components/connection";
import { toast } from "@/components/toast";
import { canReach, connection, saveForOffline, setOffline } from "@/lib/connection";
import { requestIds, type RequestIds } from "@/lib/request-id";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

// Paying re-renders the page with the next due date under the same button, so a slow double tap would pay
// that one too. Shared by all forms, because the page can swap the form itself. Forms are told apart by their
// fields: a server action is a new function on every render.
const lastSave = { form: "", at: 0 };
const DOUBLE_TAP_MS = 1000;
const fieldsOf = (fd: FormData) => [...new Set(fd.keys())].filter((k) => k !== "request_id").join();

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
  const requests = useRef<RequestIds>(null);

  const [state, dispatch] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const saved = () => {
      requests.current?.done();
      lastSave.form = fieldsOf(fd);
      lastSave.at = Date.now();
    };
    try {
      const next = await action(prev, fd);
      if (next?.ok) {
        saved();
        if (resetOnSuccess) ref.current?.reset();
        ref.current?.closest<HTMLDialogElement>("dialog:not([data-stay])")?.close();
        const message = next.toast ?? success;
        if (message) toast(message);
      }
      return next;
    } catch (e) {
      try {
        unstable_rethrow(e); // redirects
      } catch (redirected) {
        saved();
        throw redirected;
      }
      void canReach().then((ok) => setOffline(!ok));
      return { error: "The connection dropped, so this may or may not be saved. Tap again to be sure: it won't be saved twice." };
    } finally {
      busy.current = false;
      saveForOffline(true); // Balances may have changed, so the copies on the phone are old.
    }
  }, undefined);

  // React clears a form after its action runs, even when the action returns an error. Submitting by hand
  // keeps the typed values, and the busy flag stops a double tap from paying twice.
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy.current || connection().offline) return;
    const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    if (lastSave.form === fieldsOf(fd) && Date.now() - lastSave.at < DOUBLE_TAP_MS) return;
    busy.current = true;
    requests.current ??= requestIds();
    fd.set("request_id", requests.current.idFor(fd));
    startTransition(() => dispatch(fd));
  }

  return (
    <form ref={ref} action={dispatch} onSubmit={onSubmit}>
      <NeedsInternet>
        <div className={className}>{children}</div>
      </NeedsInternet>
      {state?.error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}
