"use client";

import { useEffect, useRef, useState } from "react";
import { Input, Label, SELECT } from "@/components/ui/input";
import { daysText, formatDate, nextPayday, paydayChoices } from "@/lib/dates";
import { fitting } from "@/lib/pay-check";

const CHIP =
  "press flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-md border border-border bg-background px-2 text-center text-sm font-medium has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-2 has-focus-visible:ring-ring";
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

type Often = "twice" | "once" | "other";
type Props = { days?: number[]; next?: string; today: string };

/** When a pay comes: twice a month, once, or any days. Only dates that fit those days can be picked as the next one. */
export function PayDays(props: Props) {
  // A form that is cleared after saving starts over.
  const [round, setRound] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    const onReset = () => setRound((n) => n + 1);
    form?.addEventListener("reset", onReset);
    return () => form?.removeEventListener("reset", onReset);
  }, []);
  return (
    <div ref={ref} className="col-span-2 grid grid-cols-2 gap-3">
      <Fields key={round} {...props} />
    </div>
  );
}

function Fields({ days: saved = [15, 31], next, today }: Props) {
  const [often, setOften] = useState<Often>(saved.length === 1 ? "once" : saved.length === 2 ? "twice" : "other");
  const [first, setFirst] = useState(saved[0]);
  const [second, setSecond] = useState(saved.length === 2 ? saved[1] : saved[0] === 31 ? 15 : 31);
  const [typed, setTyped] = useState(saved.join(", "));
  const [picked, setPicked] = useState(next ?? today);

  const list = often === "other" ? typed.split(/[,\s]+/).filter(Boolean).map(Number) : often === "twice" ? [first, second] : [first];
  const good = list.length > 0 && list.every((d) => Number.isInteger(d) && d >= 1 && d <= 31);
  const days = good ? [...new Set(list)].sort((a, b) => a - b) : [];
  const dates = good ? paydayChoices(days, today, next) : [];
  // The date it had when that still fits, or else the first one after it.
  const value = dates.includes(picked) ? picked : good ? fitting(picked, days) : "";

  const chip = (v: Often, label: string) => (
    <label className={CHIP}>
      <input type="radio" name="often" value={v} checked={often === v} onChange={() => setOften(v)} className="sr-only" />
      {label}
    </label>
  );
  const day = (label: string, v: number, set: (d: number) => void, other?: number) => (
    <Label className={other ? undefined : "col-span-2"}>
      {label}
      <select value={v} onChange={(e) => set(Number(e.target.value))} className={SELECT}>
        {DAYS.filter((d) => d !== other).map((d) => (
          <option key={d} value={d}>{d === 31 ? "Last day" : daysText([d])}</option>
        ))}
      </select>
    </Label>
  );

  return (
    <>
      <fieldset className="col-span-2">
        <legend className="mb-1.5 text-sm font-medium">How often each month</legend>
        <div className="flex gap-2">
          {chip("twice", "Twice")}
          {chip("once", "Once")}
          {chip("other", "Other")}
        </div>
      </fieldset>
      {often === "twice" && day("First pay", first, setFirst, second)}
      {often === "twice" && day("Second pay", second, setSecond, first)}
      {often === "once" && day("Pay day", first, setFirst)}
      {often === "other" && (
        <Label className="col-span-2">
          Days of the month
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="5, 15, 25" required />
        </Label>
      )}
      <input type="hidden" name="days" value={list.join(", ")} />
      <Label className="col-span-2">
        Next one
        <select name="next_date" value={value} onChange={(e) => setPicked(e.target.value)} required className={SELECT}>
          {!good && <option value="">Type the days first</option>}
          {dates.map((d) => (
            <option key={d} value={d}>{formatDate(d, true)}{d === today ? " (today)" : ""}</option>
          ))}
        </select>
      </Label>
      <p className="col-span-2 text-xs text-muted-foreground">
        {value && `Then ${formatDate(nextPayday(value, days))}. `}The 29th to 31st move to the last day in shorter months.
      </p>
    </>
  );
}
