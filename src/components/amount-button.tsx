"use client";

import { useState } from "react";
import { Modal } from "@/components/modal";
import { cn } from "@/lib/utils";

type Props = {
  amount: string;
  /** Said by screen readers: the amount and what a tap does. */
  label: string;
  /** Dialog heading. */
  title: string;
  className?: string;
  children: React.ReactNode;
};

/** An amount with a pencil. Tapping it opens `children`, a form for a different amount, in a dialog. */
export function AmountButton({ amount, label, title, className, children }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* Above the link that covers the card. The margins give it a bigger target without making the card taller. */}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={label}
        onClick={() => setOpen(true)}
        className={cn("relative z-1 -my-2 -mr-2 shrink-0 rounded-md py-2 pl-7 pr-2 font-semibold tabular hover:bg-muted", className)}
      >
        <svg viewBox="0 0 24 24" className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-primary" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />
        </svg>
        {amount}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={title} typeFirst>
        {children}
      </Modal>
    </>
  );
}
