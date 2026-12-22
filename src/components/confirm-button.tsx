"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { cn } from "@/lib/utils";

/** Submit button for steps that are hard to take back: the first tap asks, the second one does it. */
export function ConfirmButton({
  children,
  confirm,
  className,
  ...props
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type" | "onClick"> & { confirm: string }) {
  const { pending } = useFormStatus();
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed || pending) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed, pending]);

  return (
    <button
      {...props}
      type={armed ? "submit" : "button"}
      aria-label={armed ? undefined : props["aria-label"]}
      disabled={pending}
      // Waits a tick so the tap that asks can't also submit.
      onClick={armed ? undefined : () => setTimeout(() => setArmed(true), 0)}
      className={cn(
        "inline-flex min-h-9 items-center rounded-md text-sm text-muted-foreground hover:text-destructive disabled:opacity-50",
        className,
        armed && "font-semibold text-destructive",
      )}
    >
      {pending ? "Working…" : armed ? confirm : children}
    </button>
  );
}
