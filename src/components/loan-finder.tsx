"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { Choices } from "@/components/choices";
import { LoanImpact, planDates } from "@/components/loan-check";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { billDues, nextBillDate } from "@/lib/bills";
import { loanImpact, lowNow, lowText, type Outlook } from "@/lib/borrow";
import { monthLabel, salaryIn, type Due } from "@/lib/budget";
import { useConnection, useToday } from "@/lib/connection";
import { formatDate } from "@/lib/dates";
import { RATES_CHECKED } from "@/lib/loan-terms";
import { formatPeso, parsePeso } from "@/lib/money";
import { impliedRate, suggestLoans, type KnownRate, type Option, type Purpose, type Skipped, type SuggestLender } from "@/lib/suggest";
import { plural } from "@/lib/utils";

/** Totals you copied from a lender's app, as percent a month per lender. Kept on this device, like the theme. */
const QUOTES = "loan-quotes";
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function parseQuotes(raw: string): Record<string, number> {
  try {
    const all = JSON.parse(raw) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(all ?? {}).filter((e): e is [string, number] => typeof e[1] === "number" && e[1] >= 0));
  } catch {
    return {};
  }
}
const readQuotes = () => localStorage.getItem(QUOTES) ?? "{}";
function saveQuote(id: string, monthly: number | null) {
  const all = parseQuotes(readQuotes());
  if (monthly == null) delete all[id];
  else all[id] = monthly;
  localStorage.setItem(QUOTES, JSON.stringify(all));
  listeners.forEach((l) => l());
}

const BASIS: Record<Option["basis"], { label: string; tone: "success" | "default" | "warn" }> = {
  quote: { label: "What the app showed you", tone: "success" },
  own: { label: "Based on your own loan", tone: "success" },
  published: { label: "Estimate from published rates", tone: "default" },
  unknown: { label: "Fee unknown", tone: "warn" },
};

const SKIP_REASON: Record<Skipped["reason"], (s: Skipped) => string> = {
  limit: (s) => `Only ${formatPeso(s.available ?? 0)} available`,
  "no-limit": () => "No limit saved. Add it under Available credit",
  minimum: (s) => `Smallest loan is ${formatPeso(s.min ?? 0)}`,
  shop: () => "Doesn't work for this purpose",
};

/** Solid enough to call best: the high end comes from you or the lender, not from the legal limit. */
const isSolid = (o: Option) => o.extra.high != null && !o.capUsed;

function feeText({ extra: { low, high }, capUsed }: Option) {
  if (high == null) return low == null ? "Fee unknown" : `Fee ${formatPeso(low)} or more`;
  if (low == null) return `${capUsed ? "Fee at the legal limit:" : "Fee up to"} ${formatPeso(high)}`;
  return low === high ? `Fee ${formatPeso(high)}` : `Fee ${formatPeso(low)} to ${formatPeso(high)}`;
}

export function LoanFinder({
  lenders,
  outlook,
  today: serverToday,
  cap,
}: {
  lenders: SuggestLender[];
  outlook: Outlook;
  today: string;
  /** 0: no cap. */
  cap: number;
}) {
  const [ask, setAsk] = useState<{ amount: string; months: number; purpose: Purpose }>({ amount: "", months: 3, purpose: "cash" });
  const today = useToday(serverToday);
  const { offline } = useConnection();
  const raw = useSyncExternalStore(subscribe, readQuotes, () => "{}");
  const need = parsePeso(ask.amount) ?? 0;
  const activeCap = cap > 0 ? cap : null;
  const { dues } = outlook;
  // Bills can go on for years; two years ahead covers the longest loan on offer.
  const bills = useMemo(
    () => outlook.bills.flatMap((b) => billDues(b, nextBillDate(today, 31, 25), today).map((d) => ({ due_date: d.date, amount_centavos: b.amount_centavos }))),
    [outlook.bills, today],
  );

  const result = useMemo(() => {
    if (need <= 0) return null;
    const quotes = parseQuotes(raw);
    const known = (l: SuggestLender): KnownRate | undefined => (quotes[l.id] != null ? { monthly: quotes[l.id], from: "quote" } : l.known);
    return suggestLoans({ lenders: lenders.map((l) => ({ ...l, known: known(l) })), need, months: ask.months, purpose: ask.purpose, dues, bills, cap: activeCap, today });
  }, [lenders, dues, bills, activeCap, today, need, ask.months, ask.purpose, raw]);

  const same = result?.options.filter((o) => o.sameTerm) ?? [];
  const other = result?.options.filter((o) => !o.sameTerm) ?? [];
  const best = same[0];
  const rivals = best && isSolid(best) ? same.slice(1).filter((o) => (o.extra.low ?? 0) < best.extra.high!) : [];
  const cheaper = best?.extra.high != null ? other.find((o) => isSolid(o) && o.extra.high! < best.extra.high!) : undefined;
  const card = { need, cap: activeCap, outlook, today };

  return (
    <div className="grid gap-4">
      {offline && <p className="rounded-lg bg-muted p-3 text-sm">You&apos;re offline. This uses your last saved utang, bills and limits.</p>}
      <form
        className="grid gap-3"
        onSubmit={(e) => e.preventDefault()}
        onInput={(e) => {
          const fd = new FormData(e.currentTarget);
          setAsk({ amount: String(fd.get("need") ?? ""), months: Number(fd.get("months")), purpose: String(fd.get("purpose")) as Purpose });
        }}
      >
        <Label>
          How much do you need? (₱)
          <Input name="need" inputMode="decimal" autoComplete="off" placeholder="2,000.00" className="tabular" />
        </Label>
        <Choices
          name="months"
          label="Pay it back in"
          defaultValue="3"
          options={[{ value: "1", label: "1 mo" }, { value: "3", label: "3 mos" }, { value: "6", label: "6 mos" }, { value: "12", label: "12 mos" }]}
        />
        <Choices
          name="purpose"
          label="What for"
          defaultValue="cash"
          options={[{ value: "cash", label: "Cash" }, { value: "shopee", label: "Shopee" }, { value: "tiktok", label: "TikTok" }, { value: "gcash", label: "GCash" }]}
        />
      </form>

      <BeforeYouBorrow dues={[...dues, ...bills]} outlook={outlook} today={today} />

      {!result ? (
        <p className="text-sm text-muted-foreground">
          {ask.amount.trim() ? "Enter an amount like 2,000 or 2,000.50." : "Enter an amount to compare your lenders, lowest fee first."}
        </p>
      ) : (
        <section aria-label="Suggestions" className="grid gap-3">
          {result.options.length === 0 && (
            <p className="rounded-lg bg-muted p-3 text-sm">
              None of your lenders can cover {formatPeso(need)} right now. See why below, or try a smaller amount.
            </p>
          )}
          {best && (
            <>
              <p className="text-sm" aria-live="polite">
                {isSolid(best) ? (
                  <>
                    <b>{best.name}</b> has the lowest known fee.
                    {rivals.length > 0 && ` ${rivals.map((r) => r.name).join(" or ")} might cost less, so check the total there too.`}
                  </>
                ) : same.length === 1 ? (
                  <>
                    Only <b>{best.name}</b> fits this amount and time, and its real fee isn&apos;t known. Check the total in the app before you accept.
                  </>
                ) : (
                  <>No clear winner yet. The real fees aren&apos;t known, so check the totals in the apps and enter them below.</>
                )}
                {cheaper && ` If you can pay it back in ${plural(cheaper.months, "month")}, ${cheaper.name} costs less.`}
              </p>
              {same.map((o) => (
                <OptionCard key={o.id} o={o} best={o === best && isSolid(o)} {...card} />
              ))}
            </>
          )}
          {other.length > 0 && (
            <>
              <h3 className="text-sm font-semibold">
                {cheaper ? "Cheaper, with a different time to pay" : "Different time to pay"}
              </h3>
              {other.map((o) => (
                <OptionCard key={o.id} o={o} best={false} {...card} />
              ))}
            </>
          )}
          {result.skipped.length > 0 && (
            <details className="text-sm">
              <summary className="flex min-h-11 cursor-pointer items-center font-medium text-primary">Not suggested ({result.skipped.length})</summary>
              <ul className="grid gap-2">
                {result.skipped.map((s) => (
                  <li key={s.id} className="flex items-center gap-2">
                    <BrandLogo name={s.name} size="sm" />
                    <span className="min-w-0">
                      <span className="block font-medium">{s.name}</span>
                      <span className="block text-xs text-muted-foreground">{SKIP_REASON[s.reason](s)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="text-xs text-muted-foreground">
            Published rates checked {formatDate(RATES_CHECKED, true)}. Your offer can differ, so go by the total in the app before you accept.
          </p>
        </section>
      )}
    </div>
  );
}

function BeforeYouBorrow({ dues, outlook, today }: { dues: Due[]; outlook: Outlook; today: string }) {
  const { salary, change } = outlook;
  const low = lowNow(outlook, today);
  const month = today.slice(0, 7);
  const totals = new Map<string, number>();
  for (const d of dues) {
    const k = d.due_date.slice(0, 7);
    if (k >= month) totals.set(k, (totals.get(k) ?? 0) + d.amount_centavos);
  }
  const heaviest = [...totals].sort((a, b) => b[1] - a[1])[0];
  if (!heaviest && !low) return null;
  return (
    <div className="grid gap-1 rounded-lg bg-amber-500/15 p-3 text-sm">
      {heaviest && (
        <p>
          Your heaviest month is {monthLabel(heaviest[0])}, with <b className="tabular">{formatPeso(heaviest[1])}</b> already due in utang and bills
          {salary > 0 && ` (${Math.round((heaviest[1] / salaryIn(heaviest[0], salary, change)) * 100)}% of your salary)`}.
        </p>
      )}
      {low ? (
        <p>{lowText(low, false)}</p>
      ) : (
        <p>
          Set your <Link href="/allowance" className="font-medium text-primary underline">allowance schedule</Link> to see how low a loan would take your wallets.
        </p>
      )}
    </div>
  );
}

function OptionCard({ o, best, need, cap, outlook, today }: { o: Option; best: boolean; need: number; cap: number | null; outlook: Outlook; today: string }) {
  const impact = loanImpact(outlook, planDates(o.plan), today);
  const basis = BASIS[o.basis];
  const exact = o.extra.low === o.extra.high;
  const upTo = exact ? "" : "Up to ";
  return (
    <article className={`grid gap-3 rounded-xl border p-3 ${best ? "border-primary bg-primary/5" : "border-border"}`}>
      <div className="flex items-start gap-3">
        <BrandLogo name={o.name} />
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h4 className="font-semibold">{o.name}</h4>
            {best && <Badge className="bg-primary text-primary-foreground">Best pick</Badge>}
          </div>
          <p className="text-sm font-medium tabular">{feeText(o)}</p>
          <Badge tone={basis.tone} className="w-fit">{basis.label}</Badge>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Total to pay</dt>
          <dd className="font-medium tabular">{o.extra.high == null ? "Check the app" : `${upTo}${formatPeso(need + o.extra.high)}`}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Each month, for {plural(o.months, "month")}</dt>
          <dd className="font-medium tabular">{o.monthly == null ? "Check the app" : `${upTo}${formatPeso(o.monthly)}`}</dd>
        </div>
      </dl>

      {impact && <LoanImpact impact={impact} note={`The loan counts as already spent.${o.extra.high == null ? " Its real fee isn't known, so it can be worse." : ""}`} />}
      <p className="text-xs text-muted-foreground">
        {monthLabel(o.peak.month)} would have {o.extra.high == null ? "at least " : exact ? "" : "up to "}
        {formatPeso(o.peak.total)} due in total, utang and bills.
      </p>
      {o.overCap && cap != null && (
        <p className="text-xs font-medium text-destructive">
          Utang in {monthLabel(o.overCap.month)} would reach {formatPeso(o.overCap.total)}, over your {formatPeso(cap)} cap.
        </p>
      )}
      {o.upfront > 0 && (
        <p className="text-xs text-muted-foreground">
          It keeps up to {o.upfront}% first, so borrow about {formatPeso(Math.ceil(need / (1 - o.upfront / 100)))} to get {formatPeso(need)}.
        </p>
      )}
      {o.terms && (
        <p className="text-xs text-muted-foreground">
          {o.terms.says}
          {o.capUsed && " The high end assumes the SEC limit of 12% a month for small loans."}{" "}
          {o.terms.source && (
            <a href={o.terms.source} target="_blank" rel="noreferrer" className="text-primary underline">Source</a>
          )}
        </p>
      )}
      <QuoteForm key={`${need}-${o.months}`} o={o} need={need} />
    </article>
  );
}

function QuoteForm({ o, need }: { o: Option; need: number }) {
  const [error, setError] = useState("");
  return (
    <details className="text-sm">
      <summary className="flex min-h-9 cursor-pointer items-center font-medium text-primary">
        {o.basis === "quote" ? "Change the app's total" : "Enter the total the app shows"}
      </summary>
      <form
        className="grid gap-2 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          const total = parsePeso(String(new FormData(e.currentTarget).get("total")));
          if (total == null || total < need) return setError(`Enter a total of ${formatPeso(need)} or more.`);
          setError("");
          saveQuote(o.id, impliedRate(need, total, o.months));
        }}
      >
        <Label>
          <span className="font-normal">
            Total to pay if you get {formatPeso(need)} and pay over {plural(o.months, "month")} (₱)
          </span>
          <span className="flex gap-2">
            <Input name="total" inputMode="decimal" autoComplete="off" className="tabular" />
            <Button type="submit" variant="outline">Use this</Button>
          </span>
        </Label>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {o.basis === "quote" && (
          <Button type="button" variant="link" size="sm" className="w-fit px-0" onClick={() => saveQuote(o.id, null)}>
            Remove it and use the estimate
          </Button>
        )}
        <p className="text-xs text-muted-foreground">Saved on this device and used for other amounts too.</p>
      </form>
    </details>
  );
}
