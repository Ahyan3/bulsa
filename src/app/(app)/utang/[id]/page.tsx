import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatPeso } from "@/lib/money";
import { formatDate, manilaToday, relativeDue } from "@/lib/dates";
import { Badge, Card, Progress } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Collapsible } from "@/components/collapsible";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { FREQUENCY_LABEL, type Installment, type Utang, type Wallet } from "@/lib/types";
import { deleteUtang, payInstallment, renameUtang, unpayInstallment } from "../../actions";

export default async function UtangDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const today = manilaToday();
  const [utangRes, instRes, walletRes] = await Promise.all([
    supabase.from("utangs").select("*, lender:lenders(name)").eq("id", id).maybeSingle(),
    supabase.from("installments").select("*").eq("utang_id", id).order("seq"),
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").eq("archived", false).order("created_at"),
  ]);
  if (!utangRes.data) notFound();
  const u = utangRes.data as Utang & { lender: { name: string } | null };
  const items = (instRes.data ?? []) as Installment[];
  const wallets = (walletRes.data ?? []) as Wallet[];
  const walletName = new Map(wallets.map((w) => [w.id, w.name]));

  const paid = items.filter((i) => i.status === "paid");
  const left = items.filter((i) => i.status !== "paid").reduce((s, i) => s + i.amount_centavos, 0);
  const fees = u.total_payable_centavos - u.principal_centavos;
  const lastDue = items.at(-1)?.due_date;

  return (
    <div className="grid gap-4">
      <Link href="/utang" className="text-sm text-primary">← Utang</Link>
      <header>
        <h1 className="text-2xl font-bold tracking-tight">{u.title}</h1>
        <p className="text-sm text-muted-foreground">
          {u.lender?.name} · {FREQUENCY_LABEL[u.frequency]} · borrowed {formatDate(u.start_date, true)}
        </p>
      </header>

      <Card className="grid gap-3">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Left to pay</p>
            <p className="text-3xl font-bold tabular">{formatPeso(left)}</p>
          </div>
          {u.status === "paid_off" ? <Badge tone="success">Paid off</Badge> : lastDue && (
            <p className="text-right text-xs text-muted-foreground">Ends {formatDate(lastDue, true)}</p>
          )}
        </div>
        <Progress value={(paid.length / items.length) * 100} />
        <dl className="grid grid-cols-3 gap-2 text-xs">
          <div>
            <dt className="text-muted-foreground">Borrowed</dt>
            <dd className="tabular font-medium">{formatPeso(u.principal_centavos)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Total</dt>
            <dd className="tabular font-medium">{formatPeso(u.total_payable_centavos)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Fees + interest</dt>
            <dd className="tabular font-medium">{formatPeso(fees)}</dd>
          </div>
        </dl>
      </Card>

      <section className="grid gap-2">
        <h2 className="font-semibold">Installments</h2>
        {items.map((i) => {
          const isLate = i.status !== "paid" && i.due_date < today;
          return (
            <Card key={i.id} className="grid gap-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {i.seq}/{items.length} · {formatDate(i.due_date, true)}
                  </p>
                  {i.status === "paid" ? (
                    <p className="text-xs text-muted-foreground">
                      Paid{i.paid_from_wallet_id ? ` from ${walletName.get(i.paid_from_wallet_id) ?? "a hidden wallet"}` : ""}
                    </p>
                  ) : (
                    <Badge tone={isLate ? "danger" : "default"}>{isLate ? "Late · " : ""}{relativeDue(i.due_date, today)}</Badge>
                  )}
                </div>
                <p className={`font-semibold tabular ${i.status === "paid" ? "text-muted-foreground line-through" : ""}`}>
                  {formatPeso(i.amount_centavos)}
                </p>
              </div>
              {i.status === "paid" ? (
                <ActionForm action={unpayInstallment}>
                  <input type="hidden" name="installment_id" value={i.id} />
                  <button className="text-xs text-muted-foreground hover:underline">Undo payment</button>
                </ActionForm>
              ) : wallets.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  <Link href="/wallets" className="text-primary underline">Add a wallet</Link> to record payments.
                </p>
              ) : (
                <ActionForm action={payInstallment} className="flex gap-2">
                  <input type="hidden" name="installment_id" value={i.id} />
                  <Select name="wallet_id" aria-label="Pay from" defaultValue={wallets[0].id} className="h-9">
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
          );
        })}
      </section>

      <Collapsible summary="Rename">
        <ActionForm action={renameUtang} className="flex gap-2">
          <input type="hidden" name="id" value={u.id} />
          <Input name="title" defaultValue={u.title} aria-label="Name" className="h-9" />
          <SubmitButton size="sm" variant="outline" className="h-9">Save</SubmitButton>
        </ActionForm>
      </Collapsible>

      <Collapsible summary="Delete this utang">
        <ActionForm action={deleteUtang} className="grid gap-2">
          <input type="hidden" name="id" value={u.id} />
          <p className="text-sm text-muted-foreground">
            Removes it and its installments. Wallet balances from past payments stay as they are; undo payments first if you want them back.
          </p>
          <SubmitButton variant="destructive" pendingText="Deleting…">Delete utang</SubmitButton>
        </ActionForm>
      </Collapsible>
    </div>
  );
}
