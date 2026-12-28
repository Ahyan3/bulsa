"use client";

import { useEffect, useRef, useState } from "react";

const CHIP =
  "press flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-md border border-border bg-background px-2 text-center text-sm font-medium has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-2 has-focus-visible:ring-ring";

/** How often a bill repeats: Month, 3 months, or Custom, which asks for a number of days or months. */
export function RepeatPicker({ months = 1, days, className }: { months?: number; days?: number | null; className?: string }) {
  const start = !days && (months === 1 || months === 3) ? String(months) : "custom";
  const startUnit = days ? "days" : "months";
  const [picked, setPicked] = useState(start);
  const [unit, setUnit] = useState(startUnit);
  const ref = useRef<HTMLFieldSetElement>(null);
  const custom = picked === "custom";

  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onReset = () => {
      setPicked(start);
      setUnit(startUnit);
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [start, startUnit]);

  const chip = (value: string, label: string) => (
    <label key={value} className={CHIP}>
      <input type="radio" name="repeat" value={value} defaultChecked={value === start} onChange={() => setPicked(value)} className="sr-only" />
      {label}
    </label>
  );
  const unitChip = (value: string, label: string) => (
    <label className={CHIP}>
      <input type="radio" name="repeat-unit" value={value} defaultChecked={value === unit} onChange={() => setUnit(value)} className="sr-only" />
      {label}
    </label>
  );

  return (
    <fieldset ref={ref} className={className}>
      <legend className="mb-1.5 text-sm font-medium">Pay every</legend>
      <div className="flex gap-2">
        {chip("1", "Month")}
        {chip("3", "3 months")}
        {chip("custom", "Custom")}
      </div>
      {custom ? (
        <>
          <div className="mt-2 flex gap-2">
            <input
              name="repeat_every"
              type="number"
              inputMode="numeric"
              min={1}
              max={unit === "days" ? 365 : 12}
              required
              // Only when Custom was just picked, not when a saved bill opens with it.
              autoFocus={start !== "custom"}
              defaultValue={start === "custom" ? (days ?? months) : ""}
              placeholder={unit === "days" ? "15" : "6"}
              aria-label={`Number of ${unit}`}
              className="min-h-11 w-0 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-center text-base tabular outline-none [appearance:textfield] placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            {unitChip("days", "Days")}
            {unitChip("months", "Months")}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {unit === "days"
              ? "For load and other things you buy again when they run out. The next due counts from the day you pay."
              : "1 to 12 months. Use 12 for a yearly bill."}
          </p>
        </>
      ) : (
        <input type="hidden" name="repeat_every" value={picked} />
      )}
    </fieldset>
  );
}
