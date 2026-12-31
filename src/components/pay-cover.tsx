import { setPayJobs } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { FormDialog } from "@/components/modal";
import { SubmitButton } from "@/components/submit-button";
import { Card } from "@/components/ui/card";
import { Label, SELECT } from "@/components/ui/input";
import { daysText, formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import type { Cover, PayJobs } from "@/lib/pay-jobs";
import { plural } from "@/lib/utils";

const short = (date: string) => formatDate(date).split(", ")[1];
const when = (dates: string[]) => (dates.length > 1 ? `${plural(dates.length, "due")}, ${short(dates[0])} to ${short(dates.at(-1)!)}` : `Due ${short(dates[0])}`);

function JobSelect({ name, label, days, value, none }: { name: string; label: string; days: number[]; value: number | null; none: string }) {
  return (
    <Label>
      {label}
      <select name={name} defaultValue={value != null && days.includes(value) ? value : ""} className={SELECT}>
        <option value="">{none}</option>
        {days.map((d) => (
          <option key={d} value={d}>{d === 31 ? "Last day" : daysText([d])} pay</option>
        ))}
      </select>
    </Label>
  );
}

/** What each pay has to cover and what is left of it. `days`: the pay days of the month to choose from. */
export function PayCover({ covers, jobs, bills, days }: { covers: Cover[]; jobs: PayJobs; bills: { id: string; name: string }[]; days: number[] }) {
  return (
    <section className="grid gap-3 lg:col-span-full">
      <div>
        <h2 className="text-lg font-semibold">What each pay covers</h2>
        <p className="text-sm text-muted-foreground">Each pay lasts until the next one for the same things.</p>
      </div>
      <div className="grid gap-3 lg:auto-rows-fr lg:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))]">
        {covers.map((c) => (
          <Card key={c.date ?? "now"} className="flex flex-col gap-2 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="font-medium">{c.date ? `${formatDate(c.date)} pay` : "In your wallets now"}</h3>
              <p className="shrink-0 font-semibold tabular">{formatPeso(c.money)}</p>
            </div>
            {c.lines.map((l) => (
              <div key={l.key} className="flex items-baseline justify-between gap-3 text-muted-foreground">
                <p className="min-w-0">
                  <span className="text-foreground">{l.name}</span> · {when(l.dates)}
                </p>
                <p className="shrink-0 tabular">−{formatPeso(l.amount)}</p>
              </div>
            ))}
            {c.lines.length > 0 && (
              <div className={`mt-auto flex items-baseline justify-between gap-3 border-t border-border pt-2 font-medium ${c.left < 0 ? "text-destructive" : ""}`}>
                <p>{c.left < 0 ? "Short by" : c.food ? "Left for food" : "Left"}</p>
                <p className="shrink-0 tabular">{formatPeso(Math.abs(c.left))}</p>
              </div>
            )}
            {c.food && (
              <p className="text-xs text-muted-foreground">
                {c.left > 0 ? `${formatPeso(c.food.perDay)} a day until ${formatDate(c.food.until)}` : `Nothing for food until ${formatDate(c.food.until)}`}
              </p>
            )}
          </Card>
        ))}
      </div>
      {covers.some((c) => c.left < 0) && (
        <p className="text-sm text-muted-foreground">Where a pay is short, keep money from an earlier one, or move something to the other pay.</p>
      )}
      {days.length > 1 && (
        <FormDialog label="Choose what each pay is for" edits>
          <ActionForm action={setPayJobs} success="Saved" className="grid gap-3">
            <JobSelect name="utang" label="Utang" days={days} value={jobs.utang} none="The last pay before each due" />
            {bills.map((b) => (
              <JobSelect key={b.id} name={`bill-${b.id}`} label={b.name} days={days} value={jobs.bills[b.id] ?? null} none="The last pay before it's due" />
            ))}
            <JobSelect name="food" label="Food and everything else" days={days} value={jobs.food} none="No pay in particular" />
            <SubmitButton>Save</SubmitButton>
          </ActionForm>
        </FormDialog>
      )}
    </section>
  );
}
