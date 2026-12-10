import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatPeso } from "@/lib/money";
import { addDays, formatDate, manilaToday, relativeDue } from "@/lib/dates";
import { Badge, Card, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { payInstallment, receiveAllowance } from "./actions";
import { Select } from "@/components/ui/input";
import type { Allowance, CreditLine, Wallet } from "@/lib/types";
import { Collapsible } from "@/components/collapsible";
import { CashForm } from "@/components/cash-forms";

type DueRow = {
  id: string;
  due_date: string;
  amount_centavos: number;
  seq: number;
  utang: { id: string; title: string; installment_count: number; lender: { name: string } | null } | null;
};

export default async function Dashboard() {
  const supabase = await createClient();
  const today = manilaToday();

  const [walletsRes, unpaidRes, allowRes, settingsRes, creditRes] = await Promise.all([
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").eq("archived", false).order("created_at"),
    supabase
      .from("installments")
      .select("id,due_date,amount_centavos,seq,utang:utangs(id,title,installment_count,lender:lenders(name))")
      .eq("status", "upcoming")
      .order("due_date"),
    supabase.from("allowances").select("id,wallet_id,name,amount_centavos,schedule_days,next_date").order("next_date"),
    supabase.from("settings").select("savings_buffer_centavos").maybeSingle(),
    supabase.from("credit_lines").select("*").eq("archived", false),
  ]);
  const creditLines = (creditRes.data ?? []) as CreditLine[];

  const wallets = (walletsRes.data ?? []) as Wallet[];
  const unpaid = (unpaidRes.data ?? []) as unknown as DueRow[];
  const allowances = (allowRes.data ?? []) as Allowance[];
  const buffer = settingsRes.data?.savings_buffer_centavos ?? 0;

  const totalBalance = wallets.reduce((s, w) => s + w.balance_centavos, 0);
  const creditOwed = creditLines.reduce((s, c) => s + c.balance_centavos, 0);
  const utangLeft = unpaid.reduce((s, i) => s + i.amount_centavos, 0) + creditOwed;
  const nextAllowance = allowances[0] ?? null;
  const horizon = nextAllowance?.next_date ?? addDays(today, 30);
  const creditDue = creditLines.filter((c) => c.min_due_centavos > 0 && c.next_due_date <= horizon);
  const dueBeforeSum =
    unpaid.filter((i) => i.due_date <= horizon).reduce((s, i) => s + i.amount_centavos, 0) +
    creditDue.reduce((s, c) => s + c.min_due_centavos, 0);
  const safe = totalBalance - dueBeforeSum - buffer;
  const late =
    unpaid.filter((i) => i.due_date < today).length +
    creditLines.filter((c) => c.min_due_centavos > 0 && c.next_due_date < today).length;
  const next5 = unpaid.slice(0, 5);
  const creditSoon = creditLines
    .filter((c) => c.min_due_centavos > 0)
    .sort((a, b) => a.next_due_date.localeCompare(b.next_due_date));

  const empty = wallets.length === 0 && unpaid.length === 0 && creditLines.length === 0;

  return (
    <div className="grid gap-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Bulsa</h1>
        <form action="/auth/signout" method="post">
          <button className="text-sm text-muted-foreground hover:underline">Sign out</button>
        </form>
      </header>

      {empty && (
        <Card className="grid gap-2">
          <p className="font-medium">Welcome. Start in 3 steps:</p>
          <ol className="list-decimal pl-5 text-sm text-muted-foreground">
            <li>
              <Link className="text-primary underline" href="/wallets">Add your wallets</Link> and their balances
            </li>
            <li>
              <Link className="text-primary underline" href="/utang">Add each utang</Link>
            </li>
            <li>
              <Link className="text-primary underline" href="/allowance">Set your allowance schedule</Link>
            </li>
          </ol>
        </Card>
      )}

      <Card className="grid gap-1 bg-primary text-primary-foreground border-transparent">
        <p className="text-sm opacity-90">Safe to spend until {formatDate(horizon)}</p>
        <p className="text-4xl font-bold tabular">{formatPeso(safe)}</p>
        <p className="text-xs opacity-80 tabular">
          {formatPeso(totalBalance)} balance − {formatPeso(dueBeforeSum)} due
          {buffer > 0 ? ` − ${formatPeso(buffer)} buffer` : ""}
          {nextAllowance ? "" : " · no allowance set, using 30 days"}
        </p>
      </Card>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <CardTitle>Total balance</CardTitle>
          <p className="text-xl font-semibold tabular">{formatPeso(totalBalance)}</p>
          <p className="text-xs text-muted-foreground">{wallets.length} wallets</p>
        </Card>
        <Card>
          <CardTitle>Utang left</CardTitle>
          <p className="text-xl font-semibold tabular">{formatPeso(utangLeft)}</p>
          <p className="text-xs text-muted-foreground">
            {late > 0 ? <span className="text-destructive">{late} late</span> : `${unpaid.length} payments left`}
          </p>
        </Card>
      </div>

      {wallets.length > 0 && (
        <Collapsible summary="Log spending">
          <CashForm wallets={wallets} type="expense" today={today} />
        </Collapsible>
      )}

      <section className="grid gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Next dues</h2>
          <Link href="/utang" className="text-sm text-primary">All utang</Link>
        </div>
        {next5.length === 0 && creditSoon.length === 0 && (
          <Card className="text-sm text-muted-foreground">Nothing due. Nice.</Card>
        )}
        {creditSoon.map((c) => (
          <Link key={c.id} href="/utang">
            <Card className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{c.name}</p>
                <p className="text-xs text-muted-foreground">Credit line · minimum due</p>
              </div>
              <div className="text-right">
                <p className="font-semibold tabular">{formatPeso(c.min_due_centavos)}</p>
                <Badge tone={c.next_due_date < today ? "danger" : c.next_due_date <= addDays(today, 3) ? "warn" : "default"}>
                  {formatDate(c.next_due_date)} · {relativeDue(c.next_due_date, today)}
                </Badge>
              </div>
            </Card>
          </Link>
        ))}
        {next5.map((i) => (
          <Card key={i.id} className="grid gap-3">
            <div className="flex items-start justify-between gap-3">
              <Link href={`/utang/${i.utang?.id}`} className="min-w-0">
                <p className="truncate font-medium">{i.utang?.title}</p>
                <p className="text-xs text-muted-foreground">
                  {i.utang?.lender?.name} · {i.seq}/{i.utang?.installment_count}
                </p>
              </Link>
              <div className="text-right">
                <p className="font-semibold tabular">{formatPeso(i.amount_centavos)}</p>
                <Badge tone={i.due_date < today ? "danger" : i.due_date <= addDays(today, 3) ? "warn" : "default"}>
                  {formatDate(i.due_date)} · {relativeDue(i.due_date, today)}
                </Badge>
              </div>
            </div>
            {wallets.length > 0 && (
              <ActionForm action={payInstallment} className="flex gap-2">
                <input type="hidden" name="installment_id" value={i.id} />
                <Select name="wallet_id" aria-label="Pay from" defaultValue={wallets[0]?.id} className="h-9">
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatPeso(w.balance_centavos)})
                    </option>
                  ))}
                </Select>
                <SubmitButton size="sm" className="h-9" pendingText="Paying…">Mark paid</SubmitButton>
              </ActionForm>
            )}
          </Card>
        ))}
      </section>

      <section className="grid gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Next allowance</h2>
          <Link href="/allowance" className="text-sm text-primary">Manage</Link>
        </div>
        {nextAllowance ? (
          <Card className="flex items-center justify-between gap-3">
            <div>
              <p className="font-medium tabular">{formatPeso(nextAllowance.amount_centavos)}</p>
              <p className="text-xs text-muted-foreground">
                {nextAllowance.name} · {formatDate(nextAllowance.next_date)} ({relativeDue(nextAllowance.next_date, today).replace("late", "ago")})
              </p>
            </div>
            <ActionForm action={receiveAllowance}>
              <input type="hidden" name="id" value={nextAllowance.id} />
              <SubmitButton size="sm" variant="outline" pendingText="Adding…">Received</SubmitButton>
            </ActionForm>
          </Card>
        ) : (
          <Link href="/allowance" className={buttonVariants({ variant: "outline" })}>Set up allowance</Link>
        )}
      </section>
    </div>
  );
}
