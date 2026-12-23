"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { NeedsInternet } from "@/components/connection";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { canReach, saveForOffline, setOffline } from "@/lib/connection";
import { latestText, readBackup, summarize, type Summary } from "@/lib/export";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";

type Picked = { id: string; text: string; from: string; file: Summary; now: Summary };

const never = () => () => {};

/** Gets everything as it is right now. Throws a message to show when it can't. */
async function fetchCopy(): Promise<string> {
  const res = await fetch("/api/export", { cache: "no-store" });
  if (res.status >= 500) throw new Error("Couldn't get all your data. Try again.");
  if (!res.ok || !res.headers.get("content-type")?.includes("json")) throw new Error("You've been signed out. Sign in again.");
  const text = await res.text();
  try {
    JSON.parse(text);
  } catch {
    throw new Error("The download was cut short. Try again.");
  }
  return text;
}

function saveFile(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const problem = (e: unknown) => (e instanceof TypeError || !(e instanceof Error) ? "The connection dropped. Try again." : e.message);

/** Download a backup, or put one back. Importing replaces everything, so it goes in steps: pick, compare, save a fresh copy, replace. */
export function YourData() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState<"read" | "copy" | "import" | null>(null);
  const [error, setError] = useState("");
  // The Android app can't save files, so there both are done in Chrome.
  const inApp = useSyncExternalStore(never, () => Boolean(window.BulsaApp), () => false);

  async function step(name: NonNullable<typeof busy>, work: () => Promise<void>) {
    if (busy) return;
    setBusy(name);
    setError("");
    try {
      await work();
    } catch (e) {
      if (e instanceof TypeError) void canReach().then((ok) => setOffline(!ok));
      setError(problem(e));
    } finally {
      setBusy(null);
    }
  }

  const download = () => step("copy", async () => saveFile(await fetchCopy(), fileName("")));

  const pick = (file: File) =>
    step("read", async () => {
      const text = await file.text();
      const read = readBackup(text);
      if ("error" in read) throw new Error(read.error);
      const now = readNow(await fetchCopy());
      setSaved(false);
      setPicked({ id: crypto.randomUUID(), text, from: read.backup.exported_on, file: summarize(read.backup.tables), now });
    });

  const keepCopy = () =>
    step("copy", async () => {
      const copy = await fetchCopy();
      saveFile(copy, fileName("before-import-"));
      setPicked((p) => p && { ...p, now: readNow(copy) });
      setSaved(true);
    });

  const replace = (p: Picked) =>
    step("import", async () => {
      const body = await new Response(new Blob([p.text]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
      let res: Response;
      try {
        res = await fetch(`/api/import?id=${p.id}`, { method: "POST", body });
      } catch {
        throw new Error("The connection dropped, so this may or may not have worked. Tap Replace again to be sure: it can't run twice.");
      }
      const answer = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!answer?.ok) throw new Error(answer?.error ?? (res.redirected ? "You've been signed out. Sign in again." : "Something went wrong. Tap Replace again: it can't run twice."));
      setPicked(null);
      saveForOffline(true);
      toast({ text: "Your data is back", detail: `Everything is now as it was on ${formatDate(p.from, true)}.` });
      router.refresh();
    });

  const empty = picked != null && picked.now.wallets + picked.now.utangs + picked.now.bills + picked.now.transactions === 0;

  return (
    <div className="grid gap-3">
      <div>
        <p className="font-medium">Your data</p>
        <p className="text-xs text-muted-foreground">
          {inApp ? "To save a copy of everything, or put one back, open Bulsa in Chrome." : "Save a copy of everything, or put a saved copy back."}
        </p>
      </div>
      {!inApp && (
        <NeedsInternet>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="px-2" disabled={busy != null} onClick={download}>
              {busy === "copy" && !picked ? "Getting it…" : "Download my data"}
            </Button>
            <Button type="button" variant="outline" className="px-2" disabled={busy != null} onClick={() => input.current?.click()}>
              {busy === "read" ? "Checking…" : "Import my data"}
            </Button>
          </div>
        </NeedsInternet>
      )}
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label="Backup file"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // So the same file can be picked again.
          if (file) void pick(file);
        }}
      />
      {error && !picked && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <Modal open={picked != null} onClose={() => busy !== "import" && setPicked(null)} title="Import my data">
        {picked && (
          <div className="grid gap-4 text-sm">
            <p>
              This replaces <b>everything</b> in Bulsa with your backup from <b>{formatDate(picked.from, true)}</b>. Anything you added or changed after it will be gone.
            </p>
            <table className="w-full tabular">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th />
                  <th scope="col" className="pb-1 text-right font-medium">Now</th>
                  <th scope="col" className="pb-1 pl-3 text-right font-medium">Backup</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(
                  [
                    ["In wallets", (s) => formatPeso(s.balance)],
                    ["Wallets", (s) => s.wallets],
                    ["Utang", (s) => s.utangs],
                    ["Bills and credit lines", (s) => s.bills],
                    ["Activity entries", (s) => s.transactions.toLocaleString("en-US")],
                    ["Latest activity", latestText],
                  ] as [string, (s: Summary) => React.ReactNode][]
                ).map(([label, value]) => (
                  <tr key={label}>
                    <th scope="row" className="py-1.5 text-left font-normal">{label}</th>
                    <td className="py-1.5 text-right">{value(picked.now)}</td>
                    <td className="py-1.5 pl-3 text-right font-medium">{value(picked.file)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <NeedsInternet>
              <div className="grid gap-2">
                {!empty && (
                  <Button type="button" variant="outline" disabled={busy != null} onClick={keepCopy}>
                    {busy === "copy" ? "Getting it…" : saved ? "✓ Copy downloaded. Download again" : "1. Download what you have now"}
                  </Button>
                )}
                <Button type="button" variant="destructive" disabled={busy != null || (!saved && !empty)} onClick={() => replace(picked)}>
                  {busy === "import" ? "Replacing…" : empty ? "Import this backup" : "2. Replace everything"}
                </Button>
              </div>
            </NeedsInternet>
            {!empty && <p className="text-xs text-muted-foreground">Check that the copy is in your downloads first. If you change your mind, import that copy to go back.</p>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}

/** Reads a fresh copy for its totals. An empty account is refused as a backup but is fine here. */
function readNow(text: string): Summary {
  return summarize((JSON.parse(text) as { tables: Parameters<typeof summarize>[0] }).tables);
}

const fileName = (kind: string) => `bulsa-${kind}${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date())}.json`;
