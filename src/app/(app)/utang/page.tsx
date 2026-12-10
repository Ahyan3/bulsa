import Link from "next/link";
import { ImageAutofill } from "@/components/image-autofill";
import { createClient } from "@/lib/supabase/server";
import { formatPeso } from "@/lib/money";
import { formatDate, manilaToday } from "@/lib/dates";
import { Badge, Card, Progress } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Collapsible } from "@/components/collapsible";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { FREQUENCY_LABEL, type CreditLine, type Lender, type Wallet } from "@/lib/types";
import { CreditLines } from "@/components/credit-lines";
import { addDefaultLenders, addLender, createUtang, deleteLender, setLenderLimit } from "../actions";
import { availableCredit } from "@/lib/credit";
import { getSettings } from "@/lib/data";
import { utangCap } from "@/lib/budget";
import { centavosToInput } from "@/lib/money";

type Row = {
  id: string;
  lender_id: string;
  title: string;
  total_payable_centavos: number;
  installment_count: number;
  frequency: keyof typeof FREQUENCY_LABEL;
  status: "active" | "paid_off";
  lender: { name: string } | null;
  installments: { amount_centavos: number; status: string; due_date: string }[];
};

const lenderIdOf = (r: Row) => r.lender_id;

export default async function UtangPage() {
  const supabase = await createClient();
  const today = manilaToday();
  const [utangRes, lenderRes, creditRes, walletRes, settings] = await Promise.all([
    supabase
      .from("utangs")
      .select(
        "id,lender_id,title,total_payable_centavos,installment_count,frequency,status,lender:lenders(name),installments(amount_centavos,status,due_date)",
      )
      .order("status")
      .order("created_at", { ascending: false }),
    supabase.from("lenders").select("id,name,kind,credit_limit_centavos").order("name"),
    supabase.from("credit_lines").select("*").eq("archived", false).order("next_due_date"),
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").eq("archived", false).order("created_at"),
    getSettings(supabase),
  ]);
  const creditLines = (creditRes.data ?? []) as CreditLine[];
  const wallets = (walletRes.data ?? []) as Wallet[];
  const rows = (utangRes.data ?? []) as unknown as Row[];
  const lenders = (lenderRes.data ?? []) as Lender[];

  const active = rows.filter((r) => r.status === "active");
  const done = rows.filter((r) => r.status === "paid_off");
  const left = (r: Row) => r.installments.filter((i) => i.status !== "paid").reduce((s, i) => s + i.amount_centavos, 0);
  const credit = availableCredit(
    lenders.map((l) => ({ ...l, credit_limit_centavos: l.credit_limit_centavos ?? null })),
    rows.filter((r) => r.status === "active").map((r) => ({ lender_id: lenderIdOf(r), installments: r.installments })),
    creditLines,
  );
  const totalLeft = active.reduce((s, r) => s + left(r), 0) + creditLines.reduce((s, c) => s + c.balance_centavos, 0);

  return (
    <div className="grid gap-4">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Utang</h1>
        <p className="text-sm text-muted-foreground tabular">{formatPeso(totalLeft)} left across {active.length + creditLines.length} active</p>
      </header>

      <Collapsible summary="Add utang" open={rows.length === 0}>
        {lenders.length === 0 ? (
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">
              Add the common lenders first: TikTok PayLater, GCash GLoan/GGives/GCredit, Maya, JuanHand, BillEase, Mr. Cash.
            </p>
            <ActionForm action={addDefaultLenders}>
              <SubmitButton className="w-full">Add common lenders</SubmitButton>
            </ActionForm>
          </div>
        ) : (
          <ActionForm action={createUtang} className="grid grid-cols-2 gap-3">
            <ImageAutofill kind="utang" />
            <Label className="col-span-2">
              Lender
              <Select name="lender_id" required defaultValue="">
                <option value="" disabled>Choose…</option>
                {lenders.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </Select>
            </Label>
            <Label className="col-span-2">
              What is it for
              <Input name="title" required placeholder="Earbuds order, GLoan Dec" />
            </Label>
            <Label>
              Amount borrowed (₱)
              <Input name="principal" inputMode="decimal" required placeholder="3,000.00" className="tabular" />
            </Label>
            <Label>
              Total to pay (₱)
              <Input name="total" inputMode="decimal" required placeholder="3,420.00" className="tabular" />
            </Label>
            <Label>
              Installments
              <Input name="count" type="number" min={1} max={120} defaultValue={3} required />
            </Label>
            <Label>
              Every
              <Select name="frequency" defaultValue="monthly">
                <option value="monthly">Month</option>
                <option value="15d">15 days</option>
                <option value="30d">30 days</option>
              </Select>
            </Label>
            <Label>
              Borrowed on
              <Input name="start_date" type="date" defaultValue={today} required />
            </Label>
            <Label>
              First due date
              <Input name="first_due_date" type="date" required />
            </Label>
            <p className="col-span-2 text-xs text-muted-foreground">
              Enter what the app shows. Fees = total − borrowed. Installments split the total evenly; the last one takes any extra centavos.
            </p>
            {settings.monthly_salary_centavos > 0 && (
              <label className="col-span-2 flex items-center gap-2 text-sm">
                <input type="checkbox" name="over_cap_ok" className="h-4 w-4 accent-[var(--primary)]" />
                Add anyway if it goes over my {formatPeso(utangCap(settings))} monthly cap
              </label>
            )}
            <SubmitButton className="col-span-2">Add utang</SubmitButton>
          </ActionForm>
        )}
      </Collapsible>

      <div className="grid gap-2">
        {active.map((r) => {
          const paid = r.installments.filter((i) => i.status === "paid").length;
          const nextDue = r.installments
            .filter((i) => i.status !== "paid")
            .map((i) => i.due_date)
            .sort()[0];
          return (
            <Link key={r.id} href={`/utang/${r.id}`}>
              <Card className="grid gap-2 hover:bg-muted/40">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{r.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.lender?.name} · {FREQUENCY_LABEL[r.frequency]}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular">{formatPeso(left(r))}</p>
                    {nextDue && (
                      <Badge tone={nextDue < today ? "danger" : "default"}>Next {formatDate(nextDue)}</Badge>
                    )}
                  </div>
                </div>
                <Progress value={(paid / r.installment_count) * 100} />
                <p className="text-xs text-muted-foreground">
                  {paid} of {r.installment_count} paid · total {formatPeso(r.total_payable_centavos)}
                </p>
              </Card>
            </Link>
          );
        })}
      </div>

      {lenders.length > 0 && (
        <section id="available" className="grid scroll-mt-4 gap-2">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Available credit / loan</h2>
            {credit.tracked > 0 && <span className="text-sm text-muted-foreground tabular">{formatPeso(credit.available)} available</span>}
          </div>
          <Card className="grid gap-3">
            <p className="text-xs text-muted-foreground">
              Enter the limit or loan offer each app shows. Available = limit − what you still owe that lender. Leave blank to not track.
            </p>
            {credit.rows.map((r) => (
              <div key={r.id} className="grid gap-1">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="font-medium">{r.name}</span>
                  <span className="tabular">
                    {r.available == null ? (
                      <span className="text-muted-foreground">owe {formatPeso(r.used)}</span>
                    ) : (
                      <>
                        <b>{formatPeso(r.available)}</b> <span className="text-muted-foreground">of {formatPeso(r.limit ?? 0)}</span>
                      </>
                    )}
                  </span>
                </div>
                {r.limit != null && r.limit > 0 && <Progress value={(r.used / r.limit) * 100} />}
                <ActionForm action={setLenderLimit} className="flex gap-2">
                  <input type="hidden" name="id" value={r.id} />
                  <Input
                    name="limit"
                    inputMode="decimal"
                    placeholder="Limit (₱)"
                    defaultValue={lenders.find((l) => l.id === r.id)?.credit_limit_centavos != null ? centavosToInput(lenders.find((l) => l.id === r.id)!.credit_limit_centavos!) : ""}
                    aria-label={`${r.name} limit`}
                    className="h-8 tabular"
                    key={String(r.limit)}
                  />
                  <SubmitButton size="sm" variant="outline" className="h-8">Save</SubmitButton>
                </ActionForm>
              </div>
            ))}
          </Card>
        </section>
      )}

      <CreditLines lines={creditLines} lenders={lenders} wallets={wallets} today={today} />

      {done.length > 0 && (
        <Collapsible summary={`Paid off (${done.length})`}>
          <ul className="grid gap-2 text-sm">
            {done.map((r) => (
              <li key={r.id}>
                <Link href={`/utang/${r.id}`} className="flex justify-between hover:underline">
                  <span>{r.title}</span>
                  <span className="tabular text-muted-foreground">{formatPeso(r.total_payable_centavos)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Collapsible>
      )}

      {lenders.length > 0 && (
        <Collapsible summary={`Lenders (${lenders.length})`}>
          <ul className="mb-4 grid gap-1 text-sm">
            {lenders.map((l) => (
              <li key={l.id} className="flex items-center justify-between">
                <span>{l.name}</span>
                <ActionForm action={deleteLender} className="flex items-center gap-2">
                  <input type="hidden" name="id" value={l.id} />
                  <button className="text-xs text-muted-foreground hover:text-destructive">Remove</button>
                </ActionForm>
              </li>
            ))}
          </ul>
          <p className="mb-2 text-sm font-medium">Add a lender</p>
          <ActionForm action={addLender} resetOnSuccess className="grid gap-3">
            <Label>
              Name
              <Input name="name" required placeholder="Home Credit" />
            </Label>
            <Label>
              Kind
              <Select name="kind" defaultValue="bnpl">
                <option value="bnpl">Buy now, pay later</option>
                <option value="cash_loan">Cash loan</option>
                <option value="credit_line">Credit line</option>
              </Select>
            </Label>
            <SubmitButton>Add lender</SubmitButton>
          </ActionForm>
        </Collapsible>
      )}
    </div>
  );
}
