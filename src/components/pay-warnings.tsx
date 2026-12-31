"use client";

import Link from "next/link";
import { combinePay, fixPayday } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { Warning } from "@/components/warning";
import { daysText, formatDate, nextPayday } from "@/lib/dates";
import { store, useStored } from "@/lib/device";
import { formatPeso } from "@/lib/money";
import { isTwice, openProblems, type PayProblem } from "@/lib/pay-check";

const FINE = "bulsa-pay-fine"; // Same-day schedules someone said are right, one per line.
const LINK = "-mb-3 flex min-h-11 w-fit items-center font-semibold underline";

const list = (names: string[]) => (names.length > 2 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names.join(" and "));

type Twice = Extract<PayProblem, { kind: "twice" }>;
type Props = {
  problems: PayProblem[];
  fix?: boolean;
  /** What one payday pays, by schedule. */
  amounts?: Record<string, number>;
  className?: string;
};

/** Mistakes in the allowance schedules. `fix`: on the Allowance page, with buttons that correct them. */
export function PayWarnings({ problems, fix, amounts = {}, className }: Props) {
  const fine = (useStored(FINE) ?? "").split("\n");
  const shown = openProblems(problems, fine).filter((p) => fix || p.kind !== "twice" || p.wrong);
  const different = (key: string) => (
    <button type="button" onClick={() => store(FINE, [...fine.filter(Boolean), key].join("\n"))} className={LINK}>
      These are different pays
    </button>
  );
  if (!shown.length) return null;
  if (!fix)
    return (
      <Warning title="Check your pay schedule" className={className}>
        <p>
          {shown[0].kind === "off"
            ? `The next ${shown[0].name} is set to ${formatDate(shown[0].next_date)}, but it repeats every ${daysText(shown[0].days)}.`
            : shown[0].kind === "twice"
              ? `${shown[0].ids.length} schedules look like one pay that comes twice a month.`
              : `${list(shown[0].names)} come every ${daysText([shown[0].day])}, the same day.`}{" "}
          Safe to spend can be wrong until this is fixed.
        </p>
        <Link href="/allowance" className={LINK}>See how to fix it</Link>
      </Warning>
    );
  return shown.map((p) =>
    p.kind === "twice" ? (
      <Warning key={p.key} title="Paid twice a month?" className={className}>
        <p>These look like one pay:</p>
        <ul className="my-1 list-disc pl-5">
          {p.ids.map((id, i) => (
            <li key={id}>{p.names[i]}, next on {formatDate(p.dates[i])}</li>
          ))}
        </ul>
        <p>
          Combine them into one {p.name} of {formatPeso(amounts[p.ids[0]] ?? 0)}, every {daysText(p.days)}. It comes on {nextThree(p)}, and so on. What you
          already received stays.
        </p>
        <div className="mt-2">
          <ActionForm action={combinePay}>
            <input type="hidden" name="key" value={p.key} />
            <input type="hidden" name="next_date" value={p.next_date} />
            <SubmitButton pendingText="Combining…">Combine into one</SubmitButton>
          </ActionForm>
        </div>
        {different(p.key)}
      </Warning>
    ) : p.kind === "off" ? (
      <Warning key={p.id} title={`${p.name} has a date that doesn't fit`} className={className}>
        <p>
          The next one is {formatDate(p.next_date)}, but it repeats every {daysText(p.days)}. After that it would come again on {formatDate(p.then)}.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {p.days.length === 1 && isTwice([p.days[0], p.day]) && <Fix p={p} fix="both">Twice a month: {daysText([p.days[0], p.day].sort((a, b) => a - b))}</Fix>}
          {p.days.length === 1 && <Fix p={p} fix="days">Once a month: {daysText([p.day])}</Fix>}
          <Fix p={p} fix="date">Move it to {formatDate(p.move)}</Fix>
        </div>
      </Warning>
    ) : (
      <Warning key={p.key} title={`${list(p.names)} pay on the same day`} className={className}>
        <p>{p.names.length > 2 ? "All of them" : "Both"} come every {daysText([p.day])}. If it is one pay entered more than once, delete the extra or change its day.</p>
        {different(p.key)}
      </Warning>
    ),
  );
}

function nextThree(p: Twice) {
  const second = nextPayday(p.next_date, p.days);
  return [p.next_date, second, nextPayday(second, p.days)].map((d) => formatDate(d).split(", ")[1]).join(", ");
}

function Fix({ p, fix, children }: { p: Extract<PayProblem, { kind: "off" }>; fix: "days" | "both" | "date"; children: React.ReactNode }) {
  return (
    <ActionForm action={fixPayday}>
      <input type="hidden" name="id" value={p.id} />
      <input type="hidden" name="next_date" value={p.next_date} />
      <input type="hidden" name="fix" value={fix} />
      <SubmitButton variant="outline" className="text-foreground">{children}</SubmitButton>
    </ActionForm>
  );
}
