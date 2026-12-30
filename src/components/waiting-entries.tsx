"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { canReach, connection, saveForOffline, setOffline, useConnection } from "@/lib/connection";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { cn, plural } from "@/lib/utils";
import type { Waiting } from "@/lib/waiting";
import { dropWaiting, markWaiting, setAccount, useWaiting, waitingFor } from "@/lib/waiting-store";

const RETRY_MS = 30_000;

/** Null when it is saved, the reason when Bulsa refused it, or "later" when it didn't get through. */
async function send(w: Waiting): Promise<string | null> {
  try {
    const res = await fetch("/api/waiting", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(w),
      redirect: "error", // Signed out: it goes to the sign-in page.
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok && (await res.json()).ok) return null;
    if (res.status === 422) return String((await res.json()).error);
  } catch {
    // No connection, or no answer. It keeps its id, so sending it again can't save it twice.
  }
  return "later";
}

/** On every screen: what was typed without internet and isn't saved yet. Sends it as soon as there is a connection. */
export function WaitingEntries({ account }: { account: string }) {
  const router = useRouter();
  const { offline } = useConnection();
  const list = useWaiting(account);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const refused = list.filter((w) => w.error).length;
  const fresh = list.length - refused;

  useEffect(() => setAccount(account), [account]);

  /** `all`: the refused ones too. */
  async function sendAll(all: boolean) {
    if (busy.current || connection().offline) return;
    busy.current = true;
    setSending(true);
    let saved = 0;
    let stuck = false;
    for (const w of waitingFor(account)) {
      if (w.error && !all) continue;
      const answer = await send(w);
      if (answer === "later") {
        stuck = true;
        break;
      }
      if (answer) markWaiting(w.id, answer);
      else {
        dropWaiting(w.id);
        saved++;
      }
    }
    busy.current = false;
    setSending(false);
    if (saved) {
      toast({ text: `${plural(saved, "entry", "entries")} saved`, detail: "Typed offline, now in your balances." });
      router.refresh();
      saveForOffline(true);
    }
    if (stuck && !(await canReach())) setOffline(true);
  }

  const onOnline = useEffectEvent(() => void sendAll(true));
  const onRetry = useEffectEvent(() => void sendAll(false));
  useEffect(() => {
    if (!offline) onOnline();
  }, [offline, account]);
  useEffect(() => {
    if (offline || !fresh) return;
    onRetry(); // One was just kept because its save didn't get through.
    const t = setInterval(() => onRetry(), RETRY_MS);
    return () => clearInterval(t);
  }, [offline, fresh]);

  if (!list.length) return null;
  const total = (type: Waiting["type"]) => list.filter((w) => w.type === type).reduce((s, w) => s + w.amount, 0);
  const sums = [total("expense") > 0 && `${formatPeso(total("expense"))} spent`, total("income") > 0 && `${formatPeso(total("income"))} in`].filter(Boolean).join(", ");

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn(
          "press mb-4 flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border bg-card p-3 text-left text-sm shadow-sm",
          refused ? "border-destructive" : "border-border",
        )}
      >
        <span className="min-w-0">
          <b className="block font-semibold">
            {refused ? `${plural(refused, "entry", "entries")} couldn't be saved` : sending ? "Saving what you typed offline…" : `${plural(list.length, "entry", "entries")} waiting for internet`}
          </b>
          <span className="text-xs text-muted-foreground tabular">{sums}. Not in your balances yet.</span>
        </span>
        <span className="shrink-0 font-medium text-primary">See</span>
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title="Waiting to be saved">
        <p className="text-sm text-muted-foreground">These are only on this device. Bulsa saves them by itself when you&apos;re online.</p>
        <ul className="mt-2 divide-y divide-border">
          {list.map((w) => (
            <li key={w.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{w.category || (w.type === "income" ? "Money in" : "Spending")}{w.note && ` · ${w.note}`}</span>
                <span className="block truncate text-xs text-muted-foreground">{w.wallet} · {formatDate(w.on)}</span>
                {w.error && <span className="block text-xs text-destructive">{w.error}</span>}
              </span>
              <span className="shrink-0 font-semibold tabular">{w.type === "income" ? "+" : "−"}{formatPeso(w.amount)}</span>
              <Remove onRemove={() => dropWaiting(w.id)} />
            </li>
          ))}
        </ul>
        {!offline && (
          <Button variant="outline" disabled={sending} onClick={() => void sendAll(true)} className="mt-3 w-full">
            {sending ? "Saving…" : "Save now"}
          </Button>
        )}
      </Modal>
    </>
  );
}

/** The first tap asks, the second one does it: this is the only copy. */
function Remove({ onRemove }: { onRemove: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button type="button" onClick={armed ? onRemove : () => setArmed(true)} className={cn("min-h-11 shrink-0 text-xs", armed ? "font-semibold text-destructive" : "text-muted-foreground")}>
      {armed ? "Tap again" : "Delete"}
    </button>
  );
}
