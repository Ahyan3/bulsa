"use client";

import { useRef, useState } from "react";
import type { ExtractKind } from "@/lib/extract";

/** Shrinks a photo to fit the upload limit and strips metadata. */
async function toDataUrl(file: File, max = 1600): Promise<string> {
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error("That file isn't an image Bulsa can read. Try a screenshot.");
  });
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function setField(form: HTMLFormElement, name: string, value: string) {
  const el = form.elements.namedItem(name);
  if (el instanceof HTMLSelectElement) {
    const v = value.toLowerCase();
    const opt =
      [...el.options].find((o) => o.value.toLowerCase() === v || o.text.toLowerCase() === v) ??
      [...el.options].find((o) => o.value && (o.text.toLowerCase().includes(v) || v.includes(o.text.toLowerCase())));
    if (!opt) return false;
    el.value = opt.value;
  } else if (el instanceof HTMLInputElement) {
    el.value = value;
  } else if (el instanceof RadioNodeList) {
    const radio = [...el].find((r): r is HTMLInputElement => r instanceof HTMLInputElement && r.value.toLowerCase() === value.toLowerCase());
    if (!radio) return false;
    radio.checked = true;
    return true;
  } else return false;
  // A filled field may sit in a closed "Date and note" section; show it so it gets checked.
  const section = el.closest("details");
  if (section) section.open = true;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

// Model field name -> form field name, where they differ.
const ALIASES: Record<string, string> = { lender: "lender_id" };

/** "Fill from screenshot": reads an image with AI and fills the fields of the form it sits in. */
export function ImageAutofill({ kind }: { kind: ExtractKind }) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<{ busy?: boolean; msg?: string; error?: boolean }>({});

  async function onFile(file: File | undefined) {
    if (!file) return;
    const form = input.current?.closest("form");
    if (!form) return;
    setStatus({ busy: true, msg: "Reading screenshot…" });
    try {
      const image = await toDataUrl(file);
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, image }),
      }).catch(() => {
        throw new Error("Couldn't connect. Check your internet and try again.");
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.fields) throw new Error(json.error ?? "Couldn't read that image. Try again.");
      const fields = json.fields as Record<string, string>;
      let filled = 0;
      for (const [k, v] of Object.entries(fields)) if (setField(form, ALIASES[k] ?? k, v)) filled++;
      // Credit line name defaults to the lender's name.
      if (fields.lender && !fields.name && setField(form, "name", fields.lender)) filled++;
      setStatus(
        filled
          ? { msg: `Filled ${filled} field${filled > 1 ? "s" : ""}. Check them before saving.` }
          : { msg: "Couldn't find matching details in that image.", error: true },
      );
    } catch (e) {
      setStatus({ msg: e instanceof Error ? e.message : "Something went wrong", error: true });
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="col-span-full flex flex-wrap items-center gap-2">
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      <button
        type="button"
        disabled={status.busy}
        onClick={() => input.current?.click()}
        className="inline-flex h-10 items-center gap-2 rounded-md border border-dashed border-primary px-3 text-sm font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="9" cy="11" r="2" />
          <path d="m21 17-5-5-8 8" />
        </svg>
        {status.busy ? "Reading…" : "Fill from screenshot"}
      </button>
      {status.msg && !status.busy && (
        <span role="status" className={`text-xs ${status.error ? "text-destructive" : "text-muted-foreground"}`}>{status.msg}</span>
      )}
    </div>
  );
}
