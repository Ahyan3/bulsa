"use client";

import { useActionState, useEffect, useRef } from "react";
import type { ActionState } from "@/app/(app)/actions";
import { cn } from "@/lib/utils";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

/** A form bound to a server action. Shows the action's error under the form. */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
  onSuccess,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  onSuccess?: () => void;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) {
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.ok]);
  return (
    <form ref={ref} action={formAction} className={cn(className)}>
      {children}
      {state?.error && <p className="col-span-full text-sm text-destructive">{state.error}</p>}
    </form>
  );
}
