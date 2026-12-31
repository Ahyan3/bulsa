"use client";

import { useState } from "react";
import { Modal } from "@/components/modal";

/** An amount with a pencil. Tapping it opens `children`, a form to pay a different amount, in a dialog. */
export function AmountButton({ amount, name, children }: { amount: string; name: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* Above the link that covers the card. The margins give it a bigger target without making the card taller. */}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${amount}. Pay a different amount for ${name}`}
        onClick={() => setOpen(true)}
        className="relative z-1 -my-2 -mr-2 shrink-0 rounded-md py-2 pl-7 pr-2 font-semibold tabular hover:bg-muted"
      >
        <svg viewBox="0 0 24 24" className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-primary" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />
        </svg>
        {amount}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Pay ${name}`} typeFirst>
        {children}
      </Modal>
    </>
  );
}
