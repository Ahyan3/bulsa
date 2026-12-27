"use client";

import { useEffect, useRef, useState } from "react";

const CHIP =
  "press flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-md border border-border bg-background px-2 text-center text-sm font-medium has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-2 has-focus-visible:ring-ring";

/** How often a bill repeats: Month, 3 months, or Custom, which turns the 3 months choice into a number to type. */
export function RepeatPicker({ months = 1, className }: { months?: number; className?: string }) {
  const start = months === 1 || months === 3 ? String(months) : "custom";
  const [picked, setPicked] = useState(start);
  const ref = useRef<HTMLFieldSetElement>(null);
  const custom = picked === "custom";

  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onReset = () => setPicked(start);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [start]);

  const chip = (value: string, label: string) => (
    <label key={value} className={CHIP}>
      <input type="radio" name="repeat" value={value} defaultChecked={value === start} onChange={() => setPicked(value)} className="sr-only" />
      {label}
    </label>
  );

  return (
    <fieldset ref={ref} className={className}>
      <legend className="mb-1.5 text-sm font-medium">Pay every</legend>
      <div className="flex gap-2">
        {chip("1", "Month")}
        {custom ? (
          <label className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-2 text-sm font-medium focus-within:ring-2 focus-within:ring-ring">
            <input
              name="interval_months"
              type="number"
              inputMode="numeric"
              min={1}
              max={12}
              required
              // Only when Custom was just picked, not when a saved bill opens with it.
              autoFocus={start !== "custom"}
              defaultValue={start === "custom" ? months : ""}
              placeholder="6"
              aria-label="Number of months"
              className="w-9 min-w-0 bg-transparent text-center text-base tabular outline-none [appearance:textfield] placeholder:text-muted-foreground [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            months
          </label>
        ) : (
          <>
            {chip("3", "3 months")}
            <input type="hidden" name="interval_months" value={picked} />
          </>
        )}
        {chip("custom", "Custom")}
      </div>
      {custom && <p className="mt-1.5 text-xs text-muted-foreground">1 to 12 months. Use 12 for a yearly bill.</p>}
    </fieldset>
  );
}
