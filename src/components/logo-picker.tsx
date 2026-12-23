"use client";

import { useEffect, useId, useRef, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { cn } from "@/lib/utils";

export type LogoOption = { value: string; label: string; detail?: string; cash?: boolean; short?: boolean };

/**
 * A select that shows logos. The list opens in place under the button. A real <select> holds the value,
 * so form reset, "required" and Fill from screenshot work as they do for any other field.
 */
export function LogoPicker({
  name,
  label,
  hideLabel,
  options,
  defaultValue,
  placeholder,
  className,
}: {
  name: string;
  label: string;
  hideLabel?: boolean;
  options: LogoOption[];
  defaultValue?: string;
  /** Shown until something is picked. Without it, the first option is picked. */
  placeholder?: string;
  className?: string;
}) {
  const id = useId();
  const start = defaultValue ?? (placeholder ? "" : (options[0]?.value ?? ""));
  const [value, setValue] = useState(start);
  const [open, setOpen] = useState(false);
  const select = useRef<HTMLSelectElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const picked = options.find((o) => o.value === value) ?? (placeholder ? undefined : options[0]);

  useEffect(() => {
    const form = select.current?.form;
    if (!form) return;
    // "reset" fires before the fields change, so wait for it to finish.
    const onReset = () =>
      setTimeout(() => {
        if (select.current) select.current.value = start;
        setValue(start);
        setOpen(false);
      }, 0);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [start]);

  function pick(v: string) {
    setValue(v);
    setOpen(false);
    button.current?.focus();
  }

  return (
    <div
      className={cn("relative grid gap-1.5 text-sm", className)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          setOpen(false);
          button.current?.focus();
        }
      }}
    >
      <span id={`${id}-l`} className={hideLabel ? "sr-only" : "font-medium"}>{label}</span>
      <select
        ref={select}
        name={name}
        value={picked?.value ?? ""}
        onChange={(e) => setValue(e.target.value)}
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
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-o`}
        aria-labelledby={`${id}-l ${id}-v`}
        onClick={() => setOpen(!open)}
        className="flex h-11 w-full min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-background px-2.5 text-left"
      >
        {picked && <BrandLogo name={picked.label} cash={picked.cash} size="sm" />}
        <span id={`${id}-v`} className={cn("min-w-0 flex-1 truncate", !picked && "text-muted-foreground")}>
          {picked?.label ?? placeholder}
        </span>
        <svg viewBox="0 0 24 24" className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <ul id={`${id}-o`} hidden={!open} className="pop-in order-last w-full basis-full overflow-hidden rounded-xl border border-border bg-background p-1">
        {options.map((o) => (
          <li key={o.value}>
            <button
              type="button"
              aria-pressed={o.value === picked?.value}
              onClick={() => pick(o.value)}
              className={cn("flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-left", o.value === picked?.value ? "bg-primary/10" : "hover:bg-muted")}
            >
              <BrandLogo name={o.label} cash={o.cash} size="sm" />
              <span className="min-w-0 flex-1 truncate font-medium">{o.label}</span>
              {o.detail && <span className={cn("shrink-0 tabular", o.short ? "text-destructive" : "text-muted-foreground")}>{o.detail}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
