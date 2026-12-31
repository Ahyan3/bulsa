"use client";

import { useEffect, useId, useRef, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { Modal } from "@/components/modal";
import { cn } from "@/lib/utils";

export type LogoOption = { value: string; label: string; detail?: string; cash?: boolean; short?: boolean; hidden?: boolean; blank?: boolean };

/** `blank` options aren't an account, so they get a plain box instead of a logo. */
function OptionLogo({ o }: { o: LogoOption }) {
  if (o.blank) return <span aria-hidden className="h-6 w-6 shrink-0 rounded-md border border-dashed border-muted-foreground" />;
  return <BrandLogo name={o.label} cash={o.cash} size="sm" />;
}

/**
 * A select that shows logos. The list opens in a dialog. A real <select> holds the value,
 * so form reset, "required" and Fill from screenshot work as they do for any other field.
 */
export function LogoPicker({
  name,
  label,
  hideLabel,
  options,
  defaultValue,
  placeholder,
  hiddenLabel,
  className,
  onPick,
}: {
  name: string;
  label: string;
  hideLabel?: boolean;
  options: LogoOption[];
  defaultValue?: string;
  /** Shown until something is picked. Without it, the first option is picked. */
  placeholder?: string;
  /** Button text that brings back options marked `hidden`, for the times one is still needed. */
  hiddenLabel?: string;
  className?: string;
  /** Told about every change, a form reset included. */
  onPick?: (value: string) => void;
}) {
  const id = useId();
  const start = defaultValue ?? (placeholder ? "" : (options[0]?.value ?? ""));
  const [value, setValue] = useState(start);
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const select = useRef<HTMLSelectElement>(null);
  const onPickRef = useRef(onPick);
  useEffect(() => {
    onPickRef.current = onPick;
  });
  const picked = options.find((o) => o.value === value) ?? (placeholder ? undefined : options[0]);

  // The picked one always shows, even if Fill from screenshot chose a hidden one.
  const shown = options.filter((o) => showAll || !o.hidden || o.value === picked?.value);

  useEffect(() => {
    const form = select.current?.form;
    if (!form) return;
    // "reset" fires before the fields change, so wait for it to finish.
    const onReset = () =>
      setTimeout(() => {
        if (select.current) select.current.value = start;
        setValue(start);
        onPickRef.current?.(start);
        setOpen(false);
        setShowAll(false);
      }, 0);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [start]);

  function pick(v: string) {
    setValue(v);
    onPick?.(v);
    setOpen(false);
  }

  return (
    <div className={cn("relative grid gap-1.5 text-sm", className)}>
      <span id={`${id}-l`} className={hideLabel ? "sr-only" : "font-medium"}>{label}</span>
      <select
        ref={select}
        name={name}
        value={picked?.value ?? ""}
        onChange={(e) => {
          setValue(e.target.value);
          onPick?.(e.target.value);
        }}
        required
        tabIndex={-1}
        aria-hidden
        className="pointer-events-none absolute bottom-0 left-4 h-px w-px opacity-0"
      >
        {placeholder && <option value="" disabled />}
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-labelledby={`${id}-l ${id}-v`}
        onClick={() => setOpen(true)}
        className="flex h-11 w-full min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-background px-2.5 text-left"
      >
        {picked && <OptionLogo o={picked} />}
        <span id={`${id}-v`} className={cn("min-w-0 flex-1 truncate", !picked && "text-muted-foreground")}>
          {picked?.label ?? placeholder}
        </span>
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="m9 6 6 6-6 6" />
        </svg>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={label} picker>
        <ul className="-mx-2 -my-1">
          {shown.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                aria-pressed={o.value === picked?.value}
                onClick={() => pick(o.value)}
                className={cn("flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-left", o.value === picked?.value ? "bg-primary/10" : "hover:bg-muted")}
              >
                <OptionLogo o={o} />
                <span className="min-w-0 flex-1 truncate font-medium">{o.label}</span>
                {o.detail && <span className={cn("shrink-0 tabular", o.short ? "text-destructive" : "text-muted-foreground")}>{o.detail}</span>}
              </button>
            </li>
          ))}
          {shown.length < options.length && (
            <li>
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="flex min-h-12 w-full items-center rounded-lg px-2 text-left font-medium text-primary hover:bg-muted"
              >
                {hiddenLabel ?? "Show more"} ({options.length - shown.length})
              </button>
            </li>
          )}
        </ul>
      </Modal>
    </div>
  );
}
