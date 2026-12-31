"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Logo } from "@/components/logo";
import { Modal } from "@/components/modal";
import { useToday } from "@/lib/connection";
import { daysBetween, formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { lookAhead, type Ahead, type Dated } from "@/lib/ahead";
import { monthLabel, type DueNow } from "@/lib/budget";
import { usePickedMonth } from "@/components/picked-month";
import type { MonthProjection } from "@/lib/projection";
import { cn } from "@/lib/utils";

export type SafeLine = { key: string; name: string; date: string; amount: number };

/** What can be spent a day so the money also lasts through the tight days later. Without an allowance schedule it is only what is left after the next 30 days of dues. On tap, exactly how it was worked out. A month tapped in Dues by month shows what would be left then instead. */
export function SafeCard({
  due,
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
  /** Utang and bills still to pay this month, or in the next month with some. On the front of the card. */
  due: DueNow;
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
  const soon = lines.reduce((s, l) => s + l.amount, 0);
  const safe = balance - soon - buffer;
  const days = Math.max(daysBetween(today, until), 1);

  if (projection) {
    const months = projections.filter((p) => p.month <= projection.month);
    return <ProjectedCard {...{ projection, months, balance, buffer, hasPay, creditLines }} onBack={() => setPicked(null)} />;
  }
  const ahead = payday ? lookAhead({ balance: balance - buffer, pays, dues, today }) : null;
  if (ahead) return <AheadCard {...{ due, ahead, pays, dues, balance, buffer, lines, until, today, creditLines }} />;

  return (
    <>
      <BankCard
        due={due}
        today={today}
        balance={balance}
        short={safe < 0}
        title={`${safe < 0 ? "Short" : "Safe to spend"} until ${formatDate(until)}`}
        amount={Math.abs(safe)}
        note={safe > 0 && `About ${formatPeso(Math.floor(safe / days))} a day for ${days === 1 ? "1 day" : `${days} days`}`}
        facts={[
          { label: "In your wallets", amount: balance },
          { label: "Due", amount: soon },
          ...(buffer > 0 ? [{ label: "Buffer", amount: buffer }] : []),
        ]}
        onOpen={() => setOpen(true)}
      />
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

type Fact = { label: string; amount: number };

const FACE = "relative isolate col-start-1 row-start-1 grid content-between gap-3 overflow-hidden rounded-2xl bg-linear-to-br p-5 text-left text-white shadow-lg ring-1 ring-inset ring-white/15 backface-hidden lg:p-7";

/** Looks like a bank card: teal, or red when short, and the same in light and dark. A tap turns it over: what is due in front, safe to spend on the back. */
function BankCard({
  due,
  today,
  balance,
  short,
  title,
  amount,
  note,
  facts,
  onOpen,
}: {
  due: DueNow;
  today: string;
  balance: number;
  /** The rest is for the back. */
  short: boolean;
  title: string;
  amount: number;
  note?: React.ReactNode;
  facts: Fact[];
  /** Shows how it was worked out. */
  onOpen: () => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const front = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const color = short ? "from-red-700 to-red-950" : "from-teal-700 to-teal-950";

  function flip() {
    // Now, not after the event: the side facing away can't hold the focus.
    flushSync(() => setFlipped(!flipped));
    (flipped ? front : back).current?.focus({ preventScroll: true });
  }

  return (
    <div className="press perspective-distant">
      <div className={cn("grid transition-transform duration-500 transform-3d", flipped && "rotate-y-180")}>
        <button ref={front} type="button" onClick={flip} inert={flipped} className={cn(FACE, color)}>
          <Pocket />
          <span className="flex items-center justify-between gap-3">
            <span aria-hidden>
              <Logo className="h-6 lg:h-7" pocket="fill-white" />
            </span>
            <TurnOver />
          </span>
          <svg viewBox="0 0 40 30" className="h-7 w-auto lg:h-9" aria-hidden>
            <rect width="40" height="30" rx="5" className="fill-coin" />
            <path d="M0 10h13M0 20h13M27 10h13M27 20h13M13 0v30M27 0v30M13 15h14" fill="none" stroke="#000" strokeOpacity="0.35" strokeWidth="1.25" />
          </svg>
          <Headline
            title={due.month <= today.slice(0, 7) ? "Due this month" : `Due in ${monthLabel(due.month)}`}
            amount={due.utang + due.bills}
            note={due.utang && due.bills ? `${formatPeso(due.utang)} utang + ${formatPeso(due.bills)} bills` : due.utang ? "All utang" : due.bills ? "All bills" : undefined}
          />
          <Facts facts={[{ label: "In your wallets", amount: balance }, ...(short ? [{ label: title, amount }] : [])]} />
        </button>

        <div inert={!flipped} className={cn(FACE, color, "rotate-y-180 pt-0 lg:pt-0")}>
          {/* Under everything but See how, so a tap anywhere else turns the card. */}
          <button ref={back} type="button" onClick={flip} aria-label="Turn the card over" className="absolute inset-0 rounded-2xl -outline-offset-4!" />
          <span aria-hidden className="pointer-events-none relative -mx-5 mt-5 block h-9 bg-black/60 lg:-mx-7 lg:mt-7 lg:h-11" />
          <div className="pointer-events-none relative grid gap-3">
            <Headline title={title} amount={amount} note={note} />
            <Facts facts={facts} />
          </div>
          <div className="pointer-events-none relative -mb-2 flex items-center justify-between gap-3">
            <button type="button" aria-haspopup="dialog" onClick={onOpen} className="pointer-events-auto -ml-2 min-h-11 px-2 text-sm font-medium underline underline-offset-2">
              See how
            </button>
            <TurnOver />
          </div>
        </div>
      </div>
    </div>
  );
}

/** The pocket from the logo, printed large and faint, running off the corner. */
function Pocket() {
  return (
    <svg viewBox="124 84 264 344" className="absolute -bottom-10 -right-6 -z-10 h-56 w-auto fill-white/[0.06] lg:h-72" aria-hidden>
      <path d="M144 84H190a20 20 0 0 1 20 20V240H368a20 20 0 0 1 20 20V316a112 112 0 0 1-112 112H236A112 112 0 0 1 124 316V104a20 20 0 0 1 20-20Z" />
      <path d="M232.5 220A76 76 0 1 1 375.5 220Z" />
    </svg>
  );
}

function TurnOver() {
  return (
    <span className="flex shrink-0 items-center gap-1 text-xs font-medium">
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5" />
      </svg>
      Flip
    </span>
  );
}

function Headline({ title, amount, note }: { title: string; amount: number; note?: React.ReactNode }) {
  return (
    <span className="grid gap-1">
      <span className="text-sm">{title}</span>
      <span className="text-4xl font-bold tracking-tight tabular lg:text-5xl">{formatPeso(amount)}</span>
      {note && <span className="text-sm font-medium tabular">{note}</span>}
    </span>
  );
}

/** Along the bottom, where a card has its name and date. */
function Facts({ facts }: { facts: Fact[] }) {
  return (
    <span className="flex flex-wrap justify-between gap-x-6 gap-y-2">
      {facts.map((f) => (
        <span key={f.label} className="grid">
          <span className="text-xs text-white/85">{f.label}</span>
          <span className="text-sm font-semibold tabular">{formatPeso(f.amount)}</span>
        </span>
      ))}
    </span>
  );
}

function AheadCard({
  due,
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
  due: DueNow;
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
      <BankCard
        due={due}
        today={today}
        balance={balance}
        short={short}
        title={title}
        amount={short ? -left : perDay}
        note={short && "Even if every pay comes and you spend only on dues."}
        facts={[
          { label: "In your wallets", amount: balance },
          ...(!short && day !== until ? [{ label: `To spend until ${formatDate(until)}`, amount: perDay * wait }] : []),
        ]}
        onOpen={() => setOpen(true)}
      />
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
      <div className={cn("grid rounded-2xl border-2 border-dashed bg-card shadow-sm", left < 0 ? "border-destructive" : "border-primary")}>
        <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className="press grid gap-1 rounded-2xl p-4 pb-2 text-left lg:p-6 lg:pb-3">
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
