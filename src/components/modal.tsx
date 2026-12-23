"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A native <dialog>: a sheet from the bottom on phones, a centered box on wider screens.
 * The browser handles focus, Escape and stacking, so a picker can open on top of a form.
 * A form inside closes it after saving (see ActionForm), unless `stay` is set.
 */
export function Modal({
  open,
  onClose,
  title,
  stay = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  stay?: boolean;
  children: React.ReactNode;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    // Next keeps the page you left in memory, hidden. A dialog left open there would block the new page.
    return () => d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      data-stay={stay || undefined}
      onClose={(e) => e.target === e.currentTarget && onClose()}
      // The dialog has no padding of its own, so a click on it is a click on the backdrop.
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="sheet mx-auto mb-0 mt-auto max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border bg-card p-0 text-left text-foreground shadow-xl open:flex sm:mb-auto sm:rounded-2xl"
    >
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border py-2 pl-4 pr-2">
        <h2 id={id} className="min-w-0 truncate text-base font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
    </dialog>
  );
}

/** A button that opens its children in a dialog. What was typed stays if the dialog is closed by accident. */
export function FormDialog({
  label,
  title = label,
  variant = "row",
  stay,
  children,
}: {
  label: string;
  /** Dialog heading, when it should differ from the button. */
  title?: string;
  variant?: "row" | "link";
  /** Keep it open after saving, for lists where several rows are edited in one go. */
  stay?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn(
          variant === "row"
            ? "flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-left font-medium shadow-sm hover:bg-muted/40"
            : "flex min-h-9 w-fit items-center text-sm font-medium text-primary",
        )}
      >
        {label}
        {variant === "row" && <span aria-hidden className="text-xl leading-none text-muted-foreground">+</span>}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={title} stay={stay}>
        {children}
      </Modal>
    </>
  );
}
