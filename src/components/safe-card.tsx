"use client";

import { useState } from "react";
import { Modal } from "@/components/modal";
import { useToday } from "@/lib/connection";
import { daysBetween, formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { lookAhead, type Ahead, type Dated } from "@/lib/ahead";
import { monthLabel } from "@/lib/budget";
import { usePickedMonth } from "@/components/picked-month";
import type { MonthProjection } from "@/lib/projection";
import { cn } from "@/lib/utils";

export type SafeLine = { key: string; name: string; date: string; amount: number };

/** What can be spent a day so the money also lasts through the tight days later. Without an allowance schedule it is only what is left after the next 30 days of dues. On tap, exactly how it was worked out. A month tapped in Dues by month shows what would be left then instead. */
export function SafeCard({
  balance,
  lines,
  buffer,
  until,
  payday,
  today: serverToday,
  hasPay,
  creditLines,
  pays,
  dues,
}: {
  balance: number;
  lines: SafeLine[];
  buffer: number;
  until: string;
  /** False when no allowance is set, so `until` is just 30 days from now. */
  payday: boolean;
  today: string;
  /** A salary or an allowance is set. */
  hasPay: boolean;
  /** A credit line has a minimum due. */
  creditLines: boolean;
  /** Every payday and due from now to the last month in Dues by month. */
  pays: Dated[];
  dues: Dated[];
}) {
  const [open, setOpen] = useState(false);
  const today = useToday(serverToday);
  const { projection, projections, setPicked } = usePickedMonth();
  const due = lines.reduce((s, l) => s + l.amount, 0);
  const safe = balance - due - buffer;
  const days = Math.max(daysBetween(today, until), 1);
  const part = (n: number) => ({ width: `${Math.max(0, Math.min(100, (n / balance) * 100))}%` });

  if (projection) {
    const months = projections.filter((p) => p.month <= projection.month);
    return <ProjectedCard {...{ projection, months, balance, buffer, hasPay, creditLines }} onBack={() => setPicked(null)} />;
  }
  const ahead = payday ? lookAhead({ balance: balance - buffer, pays, dues, today }) : null;
  if (ahead) return <AheadCard {...{ ahead, pays, dues, balance, buffer, lines, until, today, creditLines }} />;

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={`press grid gap-1 rounded-xl p-4 text-left shadow-sm lg:p-6 ${safe < 0 ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground"}`}
      >
        <span className="flex items-center justify-between gap-3 text-sm">
          <span>{safe < 0 ? "Short" : "Safe to spend"} until {formatDate(until)}</span>
          <span className="flex items-center gap-1 text-xs font-medium underline underline-offset-2">See how</span>
        </span>
        <span className="text-4xl font-bold tracking-tight tabular lg:text-5xl">{formatPeso(Math.abs(safe))}</span>
        {safe > 0 && (
          <span className="text-sm font-medium tabular">
            About {formatPeso(Math.floor(safe / days))} a day for {days === 1 ? "1 day" : `${days} days`}
          </span>
        )}
        {safe >= 0 && balance > 0 && (
          <span aria-hidden className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full">
            <span className="grow bg-current" style={part(safe)} />
            <span className="flex-1 bg-current opacity-35" />
          </span>
        )}
        <span className="mt-1 text-xs tabular">
          {formatPeso(balance)} balance − {formatPeso(due)} due
          {buffer > 0 ? ` − ${formatPeso(buffer)} buffer` : ""}
        </span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={safe < 0 ? "Why you're short" : "How safe to spend works"}>
        <dl className="divide-y divide-border text-sm">
          <Row name="In your wallets" amount={formatPeso(balance)} />
          {lines.map((l) => (
            <Row key={l.key} name={l.name} detail={l.date < today ? `${formatDate(l.date)}, late` : formatDate(l.date)} amount={`− ${formatPeso(l.amount)}`} />
          ))}
          {buffer > 0 && <Row name="Savings buffer" detail="Kept aside, set in Profile" amount={`− ${formatPeso(buffer)}`} />}
          <Row name={safe < 0 ? "Short" : "Safe to spend"} amount={formatPeso(Math.abs(safe))} strong />
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">
          {payday
            ? `Counts everything due up to your next allowance on ${formatDate(until)}.`
            : `You have no allowance schedule, so this counts everything due in the next 30 days.`}
          {lines.length === 0 && " Nothing is due before then."}
        </p>
      </Modal>
    </>
  );
}

function AheadCard({
  ahead,
  pays,
  dues,
  balance,
  buffer,
  lines,
  until,
  today,
  creditLines,
}: {
  ahead: Ahead;
  pays: Dated[];
  dues: Dated[];
  balance: number;
  buffer: number;
  lines: SafeLine[];
  until: string;
  today: string;
  creditLines: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { perDay, day, days, left, afterPay } = ahead;
  const short = left < 0;
  const date = formatDate(day, day.slice(0, 4) !== today.slice(0, 4));
  const wait = Math.max(daysBetween(today, until), 1);

  // Pay and dues up to that day, by month. Late ones are in this month.
  const months = new Map<string, { pay: number; due: number }>();
  const add = (d: Dated, key: "pay" | "due") => {
    if (d.date > day || (d.date === day && !afterPay)) return;
    const k = (d.date < today ? today : d.date).slice(0, 7);
    const m = months.get(k) ?? { pay: 0, due: 0 };
    m[key] += d.amount;
    months.set(k, m);
  };
  for (const p of pays) add(p, "pay");
  for (const d of dues) add(d, "due");
  const title = short ? `Short on ${date}` : "Safe to spend a day";

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn("press grid gap-1 rounded-xl p-4 text-left shadow-sm lg:p-6", short ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground")}
      >
        <span className="flex items-center justify-between gap-3 text-sm">
          <span>{title}</span>
          <span className="shrink-0 text-xs font-medium underline underline-offset-2">See how</span>
        </span>
        <span className="text-4xl font-bold tracking-tight tabular lg:text-5xl">{formatPeso(short ? -left : perDay)}</span>
        <span className="text-sm font-medium tabular">
          {short
            ? "Even if every pay comes and you spend only on dues."
            : afterPay
              ? `Makes your money last through ${date}`
              : day === until
                ? `Until your pay on ${date}`
                : `Lasts until your pay on ${date}, when money is tightest`}
        </span>
        <span className="mt-1 text-xs tabular">
          {formatPeso(balance)} in your wallets
          {!short && day !== until && ` · ${formatPeso(perDay * wait)} of it to spend until ${formatDate(until)}`}
        </span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={short ? `Why you're short on ${date}` : "How safe to spend works"}>
        <dl className="divide-y divide-border text-sm">
          <Row name="In your wallets" amount={formatPeso(balance)} />
          {buffer > 0 && <Row name="Savings buffer" detail="Kept aside, set in Profile" amount={`− ${formatPeso(buffer)}`} />}
          {[...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, m]) => (
            <Row
              key={month}
              name={month === day.slice(0, 7) ? `${monthLabel(month)}, up to the ${ordinal(day)}` : month === today.slice(0, 7) ? `Rest of ${monthLabel(month)}` : monthLabel(month)}
              detail={`${formatPeso(m.pay)} pay − ${formatPeso(m.due)} due`}
              amount={`${m.pay < m.due ? "−" : "+"} ${formatPeso(Math.abs(m.pay - m.due))}`}
            />
          ))}
          <Row name={short ? title : `Left on ${date}`} detail={short ? undefined : afterPay ? "If you spend only on dues" : "Before your pay comes"} amount={formatPeso(Math.abs(left))} strong />
          {!short && <Row name="Safe to spend a day" detail={days === 1 ? "For 1 day" : `Split over ${days} days`} amount={formatPeso(perDay)} strong />}
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">
          {short
            ? "Move a due date, pay something smaller, or bring in other money before then. "
            : "Food, fares and everything else you buy come out of this. Spend less today and tomorrow's amount goes up. "}
          Pay that lands on the day something is due counts first.
          {creditLines && " Credit lines count only their next minimum due."}
        </p>
        {lines.length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-semibold">Due until {formatDate(until)}</h3>
            <dl className="divide-y divide-border text-sm">
              {lines.map((l) => (
                <Row key={l.key} name={l.name} detail={l.date < today ? `${formatDate(l.date)}, late` : formatDate(l.date)} amount={formatPeso(l.amount)} />
              ))}
            </dl>
          </>
        )}
      </Modal>
    </>
  );
}

/** "2027-03-28" -> "28th" */
function ordinal(date: string) {
  const n = Number(date.slice(8));
  return `${n}${n > 10 && n < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
}

/** Outlined, not filled, so it can't be taken for money that is there now. */
function ProjectedCard({
  projection,
  months,
  balance,
  buffer,
  hasPay,
  creditLines,
  onBack,
}: {
  projection: MonthProjection;
  months: MonthProjection[];
  balance: number;
  buffer: number;
  hasPay: boolean;
  creditLines: boolean;
  onBack: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { left } = projection;
  const label = monthLabel(projection.month);
  const title = `${left < 0 ? "Short" : "Left"} at the end of ${label}`;

  return (
    <>
      <div className={cn("grid rounded-xl border-2 border-dashed bg-card shadow-sm", left < 0 ? "border-destructive" : "border-primary")}>
        <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className="press grid gap-1 rounded-xl p-4 pb-2 text-left lg:p-6 lg:pb-3">
          <span className="flex items-center justify-between gap-3 text-sm">
            <span>{title}</span>
            <span className="shrink-0 text-xs font-medium underline underline-offset-2">See how</span>
          </span>
          <span className={cn("text-4xl font-bold tracking-tight tabular lg:text-5xl", left < 0 ? "text-destructive" : "text-primary")}>{formatPeso(Math.abs(left))}</span>
          <span className="text-sm font-medium">Projection, not money you have now</span>
          <span className="text-xs text-muted-foreground">
            {hasPay ? "If every paycheck comes and every due is paid." : "If every due is paid. No salary or allowance is set, so no pay is counted."} Everyday spending isn&apos;t counted.
          </span>
        </button>
        <button type="button" onClick={onBack} className="mx-4 flex min-h-11 items-center border-t border-border text-sm font-medium text-primary hover:underline lg:mx-6">
          Back to today
        </button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={title}>
        <dl className="divide-y divide-border text-sm">
          <Row name="In your wallets today" amount={formatPeso(balance)} />
          {buffer > 0 && <Row name="Savings buffer" detail="Kept aside, set in Profile" amount={`− ${formatPeso(buffer)}`} />}
          {months.map((m, n) => (
            <Row
              key={m.month}
              name={n === 0 ? `Rest of ${monthLabel(m.month)}` : monthLabel(m.month)}
              detail={`${formatPeso(m.pay)} pay − ${formatPeso(m.due)} due`}
              amount={`${m.pay < m.due ? "−" : "+"} ${formatPeso(Math.abs(m.pay - m.due))}`}
            />
          ))}
          <Row name={title} amount={formatPeso(Math.abs(left))} strong />
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">
          Pay is what is still to come this month from your allowance schedule, then your monthly salary, or your allowances if no salary is set. Food, fares and
          other everyday spending aren&apos;t counted, so you will likely have less.
          {creditLines && " Credit lines count only their next minimum due."}
        </p>
      </Modal>
    </>
  );
}

function Row({ name, detail, amount, strong }: { name: string; detail?: string; amount: string; strong?: boolean }) {
  return (
    <div className={`flex min-h-12 items-center justify-between gap-3 py-2 ${strong ? "text-base font-semibold" : ""}`}>
      <dt className="min-w-0">
        <span className="block truncate">{name}</span>
        {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
      </dt>
      <dd className="shrink-0 tabular">{amount}</dd>
    </div>
  );
}
