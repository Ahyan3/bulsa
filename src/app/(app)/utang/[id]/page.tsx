import Link from "next/link";
import { notFound } from "next/navigation";
import { LoadedAt } from "@/components/connection";
import { createClient } from "@/lib/supabase/server";
import { dbErrorText, FormError, must } from "@/lib/errors";
import { getPayLater } from "@/lib/data";
import { formatPeso } from "@/lib/money";
import { addDays, formatDate, manilaToday, now } from "@/lib/dates";
import { Badge, CARD, Card, Steps } from "@/components/ui/card";
import { RelativeDue } from "@/components/due-badge";
import { BrandLogo } from "@/components/brand-logo";
import { FormDialog, PageActions } from "@/components/modal";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import { LenderPage } from "@/components/lender-account";
import { LateFeeForm, LateFeeNote } from "@/components/late-fee";
import { PayForm } from "@/components/pay-form";
import { SubmitButton } from "@/components/submit-button";
import { SwipeCard } from "@/components/swipe-card";
import { DELETE_UTANG_NOTE, RenameUtangForm } from "@/components/utang-forms";
import { FREQUENCY_LABEL, type Installment, type Purchase, type Utang, type Wallet } from "@/lib/types";
import { deleteUtang, unpayInstallment } from "../../actions";

export const metadata = { title: "Utang" };

export default async function UtangDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const today = manilaToday();
  const [utangRes, instRes, walletRes] = await Promise.all([
    supabase.from("utangs").select("*, lender:lenders(id,name)").eq("id", id).maybeSingle(),
    supabase.from("installments").select("*").eq("utang_id", id).order("seq"),
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").eq("archived", false).order("created_at"),
  ]);
  // 22P02: the address isn't a real id.
  if (utangRes.error?.code === "22P02") notFound();
  if (utangRes.error) throw new FormError(dbErrorText(utangRes.error));
  if (!utangRes.data) notFound();
  const u = utangRes.data as Utang & { lender: { id: string; name: string } | null };
  const items = (must(instRes) ?? []) as Installment[];
  const wallets = (must(walletRes) ?? []) as Wallet[];
  const walletName = new Map(wallets.map((w) => [w.id, w.name]));

  if (u.monthly_bills && u.lender) {
    const [purchaseRes, later] = await Promise.all([
      supabase
        .from("paylater_purchases")
        .select("id,title,amount_centavos,total_centavos,months,first_due_date")
        .eq("utang_id", id)
        .order("bought_on", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(50),
      getPayLater(supabase, today, u.lender.id),
    ]);
    const purchases = (must(purchaseRes) ?? []) as Purchase[];
    return <LenderPage id={id} lender={u.lender} items={items} purchases={purchases} wallets={wallets} walletName={walletName} later={later} today={today} />;
  }

  const paid = items.filter((i) => i.status === "paid");
  const left = items.filter((i) => i.status !== "paid").reduce((s, i) => s + i.amount_centavos, 0);
  const fees = u.total_payable_centavos - u.principal_centavos;
  const nextUnpaid = items.find((i) => i.status !== "paid");
  const lastDue = items.at(-1)?.due_date;

  return (
    <div className="relative grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-6">
      <LoadedAt at={now()} />
      <Link href="/utang" className="flex min-h-9 w-fit items-center text-sm font-medium text-primary hover:underline lg:col-span-2 lg:-mb-4">← Utang</Link>
      <header className="flex items-center gap-3 lg:col-span-2">
        <BrandLogo name={u.lender?.name ?? u.title} size="lg" />
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-bold tracking-tight">{u.title}</h1>
          <p className="text-sm text-muted-foreground">
            {u.lender?.name} · {FREQUENCY_LABEL[u.frequency]} · borrowed {formatDate(u.start_date, true)}
          </p>
        </div>
      </header>

      <Card className="grid gap-3 lg:sticky lg:top-8 lg:col-start-2 lg:row-start-3">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Left to pay</p>
            <p className="text-3xl font-bold tabular">{formatPeso(left)}</p>
          </div>
          {u.status === "paid_off" ? <Badge tone="success">Paid off</Badge> : lastDue && (
            <p className="text-right text-xs text-muted-foreground">Ends {formatDate(lastDue, true)}</p>
          )}
        </div>
        <div className="grid gap-1.5">
          <Steps paid={paid.length} total={items.length} />
          <p className="text-xs text-muted-foreground">{paid.length} of {items.length} paid</p>
        </div>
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

      <section className="grid gap-2 lg:col-start-1 lg:row-start-3 lg:gap-3 xl:grid-cols-2 xl:items-start">
        <h2 className="font-semibold xl:col-span-2">Installments</h2>
        {items.map((i) => (
          <SwipeCard
            key={i.id}
            name={`${i.seq} of ${items.length}`}
            className={CARD}
            end={
              i.status === "paid"
                ? [
                    {
                      label: "Undo",
                      icon: "undo",
                      title: `Undo payment ${i.seq} of ${items.length}?`,
                      body: (
                        <ActionForm action={unpayInstallment} success="Payment undone. Balance put back." className="grid gap-4">
                          <input type="hidden" name="installment_id" value={i.id} />
                          <p className="text-sm text-muted-foreground tabular">{formatPeso(i.amount_centavos)} goes back to the wallet, and this one is unpaid again.</p>
                          <SubmitButton pendingText="Undoing…">Undo payment</SubmitButton>
                        </ActionForm>
                      ),
                    },
                  ]
                : wallets.length > 0
                  ? [{ label: "Pay", icon: "pay", title: `Pay ${i.seq} of ${items.length}`, body: <PayForm id={i.id} amount={i.amount_centavos} title={u.title} wallets={wallets} /> }]
                  : []
            }
          >
            <Card className="grid gap-2">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">
                    {i.seq}/{items.length} · {formatDate(i.due_date, true)}
                  </p>
                  {i.status === "paid" ? (
                    <p className="truncate text-xs text-muted-foreground">
                      Paid{i.paid_from_wallet_id ? ` from ${walletName.get(i.paid_from_wallet_id) ?? "a hidden wallet"}` : ""}
                    </p>
                  ) : (
                    <Badge tone={i.due_date < today ? "danger" : i.due_date <= addDays(today, 3) ? "warn" : "default"}>
                      <RelativeDue date={i.due_date} today={today} />
                    </Badge>
                  )}
                </div>
                <p className={`font-semibold tabular ${i.status === "paid" ? "text-muted-foreground line-through" : ""}`}>
                  {formatPeso(i.amount_centavos)}
                </p>
              </div>
              <LateFeeNote due={i} />
              {i.status === "paid" ? (
                <ActionForm action={unpayInstallment} success="Payment undone. Balance put back.">
                  <input type="hidden" name="installment_id" value={i.id} />
                  <ConfirmButton confirm="Tap again to undo">Undo payment</ConfirmButton>
                </ActionForm>
              ) : wallets.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  <Link href="/wallets" className="text-primary underline">Add a wallet</Link> to record payments.
                </p>
              ) : i.id === nextUnpaid?.id || i.due_date <= today ? (
                <PayForm id={i.id} amount={i.amount_centavos} title={u.title} wallets={wallets} />
              ) : (
                <details>
                  <summary className="-mb-2 flex min-h-9 cursor-pointer items-center text-sm font-medium text-primary">Pay early</summary>
                  <div className="mt-3">
                    <PayForm id={i.id} amount={i.amount_centavos} title={u.title} wallets={wallets} />
                  </div>
                </details>
              )}
              {i.status !== "paid" && <LateFeeForm due={i} today={today} />}
            </Card>
          </SwipeCard>
        ))}
      </section>

      <PageActions>
      <FormDialog label="Rename" edits>
        <RenameUtangForm id={u.id} title={u.title} />
      </FormDialog>

      <FormDialog label="Delete this utang" edits>
        <ActionForm action={deleteUtang} className="grid gap-2">
          <input type="hidden" name="id" value={u.id} />
          <p className="text-sm text-muted-foreground">
            {DELETE_UTANG_NOTE}
          </p>
          <ConfirmButton confirm="Tap again to delete for good" className="min-h-11 justify-center border border-border text-destructive">Delete utang</ConfirmButton>
        </ActionForm>
      </FormDialog>
      </PageActions>
    </div>
  );
}
