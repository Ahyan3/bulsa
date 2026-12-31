"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { useConnection } from "@/lib/connection";
import { cn } from "@/lib/utils";

/**
 * A native <dialog>: a sheet from the bottom on phones, a centered box on wider screens.
 * The browser handles focus, Escape and stacking, so a picker can open on top of a form.
 * A form inside closes it after saving (see ActionForm), unless `stay` is set.
 * A click outside does nothing, so a stray one can't close it: only Escape (back on Android) and the X do.
 */
export function Modal({
  open,
  onClose,
  title,
  stay = false,
  typeFirst = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  stay?: boolean;
  /** On a computer, start in the first field instead of on the close button. */
  typeFirst?: boolean;
  children: React.ReactNode;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Not on touch screens: the keyboard would jump up over the form.
      if (typeFirst && matchMedia("(min-width: 64rem) and (pointer: fine)").matches) {
        d.querySelector<HTMLInputElement>("input:not([type=hidden], [type=file], [type=radio], [type=checkbox])")?.focus({ preventScroll: true });
      }
    }
    if (!open && d.open) d.close();
    // Next keeps the page you left in memory, hidden. A dialog left open there would block the new page.
    return () => d.close();
  }, [open, typeFirst]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      data-stay={stay || undefined}
      onClose={(e) => e.target === e.currentTarget && onClose()}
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

/**
 * A page's main buttons. On phones they are rows in the list; on a computer they sit at the top right, next to the title.
 * The page's outer element needs `relative`.
 */
export function PageActions({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-4 lg:absolute lg:right-0 lg:top-0 lg:flex lg:gap-2">{children}</div>;
}

/** A button that opens its children in a dialog. What was typed stays if the dialog is closed by accident. */
export function FormDialog({
  label,
  title = label,
  variant = "row",
  primary,
  compact,
  edits,
  icon,
  stay,
  worksOffline,
  className,
  children,
}: {
  label: string;
  /** Dialog heading, when it should differ from the button. */
  title?: string;
  variant?: "row" | "link" | "tile";
  /** The one thing to do on this page: filled in on a computer, where rows are buttons. */
  primary?: boolean;
  /** A small filled button on phones too, for one that sits beside the title. */
  compact?: boolean;
  /** Changes something that exists, so on a computer the button has no plus. */
  edits?: boolean;
  /** Path of the icon on a tile. */
  icon?: string;
  /** Keep it open after saving, for lists where several rows are edited in one go. */
  stay?: boolean;
  /** Saves nothing to the server, or keeps it on the device until there is internet. */
  worksOffline?: boolean;
  /** For the button. */
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Links open details too, which are fine to read offline. Rows and tiles only hold a form.
  const blocked = useConnection().offline && variant !== "link" && !worksOffline;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        disabled={blocked}
        onClick={() => setOpen(true)}
        className={cn(
          "disabled:cursor-not-allowed disabled:opacity-50",
          variant === "tile"
            ? "press flex min-h-20 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-1 py-2 text-center text-xs font-medium shadow-sm hover:bg-muted/40 xl:min-h-12 xl:flex-row xl:gap-2 xl:text-sm"
            : variant === "row"
            ? cn(
                "flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-left font-medium shadow-sm hover:bg-muted/40",
                "lg:h-10 lg:w-fit lg:flex-row-reverse lg:justify-end lg:gap-2 lg:rounded-md lg:px-4 lg:py-0 lg:text-sm",
                primary && "lg:border-primary lg:bg-primary lg:text-primary-foreground lg:hover:bg-primary/90",
                compact && "max-lg:h-10 max-lg:w-fit max-lg:flex-row-reverse max-lg:gap-1.5 max-lg:rounded-md max-lg:border-primary max-lg:bg-primary max-lg:px-3 max-lg:py-0 max-lg:text-sm max-lg:text-primary-foreground max-[22rem]:px-2",
              )
            : "flex min-h-9 w-fit items-center text-sm font-medium text-primary hover:underline",
          className,
        )}
      >
        {variant === "tile" && (
          <svg viewBox="0 0 24 24" className="h-6 w-6 text-primary" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={icon} />
          </svg>
        )}
        {label}
        {variant === "row" && <span aria-hidden className={cn("text-xl leading-none text-muted-foreground", primary && "lg:text-primary-foreground", compact && "max-lg:text-primary-foreground max-[22rem]:hidden", edits && "lg:hidden")}>+</span>}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={title} stay={stay} typeFirst>
        {children}
      </Modal>
    </>
  );
}
