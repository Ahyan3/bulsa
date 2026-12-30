"use client";

import Link from "next/link";
import { fixPayday } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { Warning } from "@/components/warning";
import { formatDate } from "@/lib/dates";
import { store, useStored } from "@/lib/device";
import type { PayProblem } from "@/lib/pay-check";

const FINE = "bulsa-pay-fine"; // Same-day schedules someone said are right, one per line.
const LINK = "-mb-3 flex min-h-11 w-fit items-center font-semibold underline";

const list = (names: string[]) => (names.length > 2 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names.join(" and "));

/** Mistakes in the allowance schedules. `fix`: on the Allowance page, with buttons that correct them. */
export function PayWarnings({ problems, fix, className }: { problems: PayProblem[]; fix?: boolean; className?: string }) {
  const fine = (useStored(FINE) ?? "").split("\n");
  const shown = problems.filter((p) => p.kind === "off" || !fine.includes(p.key));
  if (!shown.length) return null;
  if (!fix)
    return (
      <Warning title="Check your pay schedule" className={className}>
        <p>
          {shown[0].kind === "off"
            ? `The next ${shown[0].name} is set to ${formatDate(shown[0].next_date)}, but it repeats every ${shown[0].days.join(" & ")}.`
            : `${list(shown[0].names)} come every ${shown[0].day}, the same day.`}{" "}
          Safe to spend can be wrong until this is fixed.
        </p>
        <Link href="/allowance" className={LINK}>See how to fix it</Link>
      </Warning>
    );
  return shown.map((p) =>
    p.kind === "off" ? (
      <Warning key={p.id} title={`${p.name} has a date that doesn't fit`} className={className}>
        <p>
          The next one is {formatDate(p.next_date)}, but it repeats every {p.days.join(" & ")}. After that it would come again on {formatDate(p.then)}.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {p.days.length === 1 && <Fix p={p} fix="days">Repeat every {p.day}</Fix>}
          <Fix p={p} fix="date">Move it to {formatDate(p.move)}</Fix>
        </div>
      </Warning>
    ) : (
      <Warning key={p.key} title={`${list(p.names)} pay on the same day`} className={className}>
        <p>{p.names.length > 2 ? "All of them" : "Both"} come every {p.day}. If it is one pay entered more than once, delete the extra or change its day.</p>
        <button type="button" onClick={() => store(FINE, [...fine.filter(Boolean), p.key].join("\n"))} className={LINK}>
          These are different pays
        </button>
      </Warning>
    ),
  );
}

function Fix({ p, fix, children }: { p: Extract<PayProblem, { kind: "off" }>; fix: "days" | "date"; children: React.ReactNode }) {
  return (
    <ActionForm action={fixPayday}>
      <input type="hidden" name="id" value={p.id} />
      <input type="hidden" name="next_date" value={p.next_date} />
      <input type="hidden" name="fix" value={fix} />
      <SubmitButton variant="outline" className="text-foreground">{children}</SubmitButton>
    </ActionForm>
  );
}
