"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { CashForm, TransferForm } from "@/components/cash-forms";
import { Modal } from "@/components/modal";
import { ICON } from "@/components/quick-actions";
import { useConnection } from "@/lib/connection";
import type { PayLater } from "@/lib/paylater";
import type { Wallet } from "@/lib/types";
import { cn } from "@/lib/utils";

type Action = "transfer" | "income" | "spend";

// Spend is last, so it is the one closest to the thumb.
const ACTIONS: { key: Action; label: string }[] = [
  { key: "transfer", label: "Transfer" },
  { key: "income", label: "Money in" },
  { key: "spend", label: "Spend" },
];

/** Bottom right, clear of the bar on phones. The close button lands exactly on the plus. */
const CORNER = "fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 lg:bottom-8 lg:right-8";
const ROUND = "press flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground";

const Plus = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={cn("h-7 w-7", className)} fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

/** The + button: Spend, Money in and Transfer from anywhere on the page. `later`: pay-later apps that spending can go on. */
export function AddMenu({ wallets, today, later }: { wallets: Wallet[]; today: string; later?: PayLater }) {
  const menu = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState<Action | null>(null);
  const { offline } = useConnection();

  // Next keeps the page you left in memory, hidden. A menu left open there would block the new page.
  useLayoutEffect(() => {
    const d = menu.current;
    return () => d?.close();
  }, []);

  function pick(action: Action) {
    menu.current?.close();
    setForm(action);
  }
  const close = () => setForm(null);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label="Add spending, money in or a transfer"
        disabled={offline}
        onClick={() => menu.current?.showModal()}
        className={cn(CORNER, ROUND, "z-10 shadow-lg shadow-black/25 hover:brightness-110 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground")}
      >
        <Plus />
      </button>

      <dialog
        ref={menu}
        aria-label="Add"
        // Anything that isn't a button is the backdrop.
        onClick={(e) => !(e.target as Element).closest("button") && menu.current?.close()}
        className="add-menu fixed inset-0 m-0 h-full max-h-none w-full max-w-none bg-transparent p-0"
      >
        <div className={cn(CORNER, "grid justify-items-end gap-3")}>
          {ACTIONS.filter((a) => a.key !== "transfer" || wallets.length > 1).map((a) => (
            <button key={a.key} type="button" onClick={() => pick(a.key)} className="add-item press flex items-center gap-3 pr-1">
              <span className="rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground shadow-md">{a.label}</span>
              <span className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-card text-primary shadow-md">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d={ICON[a.key]} />
                </svg>
              </span>
            </button>
          ))}
          <button type="button" aria-label="Close" onClick={() => menu.current?.close()} className={ROUND}>
            <Plus className="add-close rotate-45" />
          </button>
        </div>
      </dialog>

      <Modal open={form === "spend"} onClose={close} title="Log spending" typeFirst>
        <CashForm wallets={wallets} type="expense" today={today} later={later} />
      </Modal>
      <Modal open={form === "income"} onClose={close} title="Log income" typeFirst>
        <CashForm wallets={wallets} type="income" today={today} />
      </Modal>
      {wallets.length > 1 && (
        <Modal open={form === "transfer"} onClose={close} title="Transfer between wallets" typeFirst>
          <TransferForm wallets={wallets} />
        </Modal>
      )}
    </>
  );
}
