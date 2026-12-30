import { Badge } from "@/components/ui/badge";
import { Card, Progress } from "@/components/ui/card";
import { monthLabel } from "@/lib/budget";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { limitState, type CategorySpend, type SpendMonth } from "@/lib/spending";
import { plural } from "@/lib/utils";

const MOST = 30; // Entries listed per category. The rest are on Activity.

function Category({ c }: { c: CategorySpend }) {
  const state = c.limit ? limitState(c.total, c.limit) : null;
  return (
    <details className="group">
      <summary className="grid cursor-pointer list-none gap-2 py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-3">
          <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-lg">{c.emoji}</span>
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="flex items-baseline justify-between gap-3">
              <span className="truncate font-medium">{c.name}</span>
              <span className="font-semibold tabular">{formatPeso(c.total)}</span>
            </span>
            <span className="flex items-center justify-between gap-3 text-xs text-muted-foreground tabular">
              <span>{c.limit ? `Limit ${formatPeso(c.limit)}` : `${c.share}% of spending`}</span>
              {c.limit && (
                <Badge tone={state === "over" ? "danger" : state === "near" ? "warn" : "success"}>
                  {state === "over" ? `${formatPeso(c.total - c.limit)} over` : `${formatPeso(c.limit - c.total)} left`}
                </Badge>
              )}
            </span>
          </span>
        </span>
        {/* With a limit the bar is how much of it is used. Without one, the share of the month's spending. */}
        <Progress value={c.limit ? (c.total / c.limit) * 100 : c.share} over={c.limit != null} className={c.limit ? undefined : "opacity-60"} />
      </summary>
      {c.rows.length === 0 ? (
        <p className="pb-3 text-sm text-muted-foreground">Nothing spent here.</p>
      ) : (
        <ul className="grid gap-2 pb-4 text-sm">
          {c.rows.slice(0, MOST).map((r) => (
            <li key={r.id} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">
                <span className="text-muted-foreground">{formatDate(r.occurred_on)}</span> {r.note}
              </span>
              <span className="tabular">{formatPeso(r.amount_centavos)}</span>
            </li>
          ))}
          {c.rows.length > MOST && <li className="text-xs text-muted-foreground">{plural(c.rows.length - MOST, "older one")} on Activity.</li>}
        </ul>
      )}
    </details>
  );
}

/** One month of spending by category. Tap a category to see what is in it. */
export function SpendingMonth({ data: m, before, current }: { data: SpendMonth; before?: SpendMonth; current: boolean }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-6">
      {m.categories.length === 0 ? (
        <Card className="text-sm text-muted-foreground">
          {current ? "No spending logged this month. Tap Log spending on Home or Activity, and it adds up here by category." : "No spending logged."}
        </Card>
      ) : (
        <Card className="divide-y divide-border py-0">
          {m.categories.map((c) => (
            <Category key={c.name} c={c} />
          ))}
        </Card>
      )}
      <Card>
        <dl className="grid gap-1.5 text-sm">
          {[
            ...(before ? [[`Spent in ${monthLabel(before.month)}`, before.total] as const] : []),
            ["Utang paid", m.utang] as const,
            ["Bills paid", m.bills] as const,
          ].map(([label, amount]) => (
            <div key={label} className="flex items-baseline justify-between gap-3">
              <dt>{label}</dt>
              <dd className="font-semibold tabular">{formatPeso(amount)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-muted-foreground">Utang isn&apos;t in the spending total, and neither are bills, unless one has a category. Something bought with pay later counts on the day you bought it.</p>
      </Card>
    </div>
  );
}
