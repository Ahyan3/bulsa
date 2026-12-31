"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { CashForm, TransferForm } from "@/components/cash-forms";
import { Modal } from "@/components/modal";
import { ICON } from "@/components/quick-actions";
import { useConnection } from "@/lib/connection";
import type { PayLater } from "@/lib/paylater";
import type { Wallet } from "@/lib/types";
import { cn } from "@/lib/utils";

export type AddItem = {
  key: string;
  label: string;
  /** Path of its icon. */
  icon: string;
  /** Heading of the dialog it opens. */
  title: string;
  body: React.ReactNode;
  worksOffline?: boolean;
};

/** Bottom right, clear of the bar on phones. The close button lands exactly on the plus. */
const CORNER = "fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 lg:bottom-8 lg:right-8";
const ROUND = "press flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground";

const Plus = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={cn("h-7 w-7", className)} fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

/** The round + button and the choices that rise out of it. `items`: the last one is closest to the thumb. */
export function PlusMenu({ label, items }: { /** For screen readers. */ label: string; items: AddItem[] }) {
  const menu = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState<string | null>(null);
  const { offline } = useConnection();
  const shown = items.filter((i) => i.worksOffline || !offline);

  // Next keeps the page you left in memory, hidden. A menu left open there would block the new page.
  useLayoutEffect(() => {
    const d = menu.current;
    return () => d?.close();
  }, []);

  function pick(key: string) {
    menu.current?.close();
    setForm(key);
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={label}
        disabled={shown.length === 0}
        onClick={() => menu.current?.showModal()}
        className={cn(CORNER, ROUND, "z-10 shadow-lg shadow-black/25 hover:brightness-110 disabled:opacity-50")}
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
          {shown.map((a) => (
            <button key={a.key} type="button" onClick={() => pick(a.key)} className="add-item press flex items-center gap-3 pr-1">
              <span className="rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground shadow-md">{a.label}</span>
              <span className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-card text-primary shadow-md">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d={a.icon} />
                </svg>
              </span>
            </button>
          ))}
          <button type="button" aria-label="Close" onClick={() => menu.current?.close()} className={ROUND}>
            <Plus className="add-close rotate-45" />
          </button>
        </div>
      </dialog>

      {items.map((i) => (
        <Modal key={i.key} open={form === i.key} onClose={() => setForm(null)} title={i.title} typeFirst>
          {i.body}
        </Modal>
      ))}
    </>
  );
}

/** On Home: Spend, Money in and Transfer from anywhere on the page. `later`: pay-later apps that spending can go on. */
export function AddMenu({ wallets, today, later }: { wallets: Wallet[]; today: string; later?: PayLater }) {
  const transfer: AddItem = { key: "transfer", label: "Transfer", icon: ICON.transfer, title: "Transfer between wallets", body: <TransferForm wallets={wallets} /> };
  return (
    <PlusMenu
      label="Add spending, money in or a transfer"
      items={[
        ...(wallets.length > 1 ? [transfer] : []),
        { key: "income", label: "Money in", icon: ICON.income, title: "Log income", worksOffline: true, body: <CashForm wallets={wallets} type="income" today={today} /> },
        { key: "spend", label: "Spend", icon: ICON.spend, title: "Log spending", worksOffline: true, body: <CashForm wallets={wallets} type="expense" today={today} later={later} /> },
      ]}
    />
  );
}
