"use client";

import { useState } from "react";
import { receiveAllowance } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { AmountButton } from "@/components/amount-button";
import { Modal } from "@/components/modal";
import { SubmitButton } from "@/components/submit-button";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useConnection } from "@/lib/connection";
import { formatDate, relativeDue } from "@/lib/dates";
import { centavosToInput, formatPeso } from "@/lib/money";

type Pay = { id: string; name: string; next_date: string };
type Props = { a: Pay; amount: number; today: string };

/** Receive a payday with the amount that arrived. Says so when its date hasn't come yet. */
function ReceiveForm({ a, amount, today }: Props) {
  const early = a.next_date > today;
  return (
    <ActionForm action={receiveAllowance} className="grid gap-3">
      <input type="hidden" name="id" value={a.id} />
      <input type="hidden" name="next_date" value={a.next_date} />
      {early && <input type="hidden" name="early" value="yes" />}
      {early && (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          This is the pay for <strong>{formatDate(a.next_date)}</strong>, {relativeDue(a.next_date, today)}. Only continue if it already came.
        </p>
      )}
      <Label>
        Amount received (₱)
        <Input key={`${a.next_date}-${amount}`} name="amount" inputMode="decimal" required defaultValue={centavosToInput(amount)} className="tabular" />
      </Label>
      <p className="text-xs text-muted-foreground">Only for {formatDate(a.next_date)}. Your usual pay doesn&apos;t change.</p>
      <SubmitButton pendingText="Adding…">{early ? "It came early, add it" : "Received"}</SubmitButton>
    </ActionForm>
  );
}

/** What a payday pays. Tapping it receives a different amount this time, for pay that isn't the same every time. */
export function ReceiveAmount({ className, ...pay }: Props & { className?: string }) {
  const { a, amount } = pay;
  return (
    <AmountButton amount={formatPeso(amount)} label={`${formatPeso(amount)}. Receive a different amount for ${a.name}`} title={`Receive ${a.name}`} className={className}>
      <ReceiveForm {...pay} />
    </AmountButton>
  );
}

/**
 * One tap on a payday that has come. Receiving moves the schedule to the next payday under the same button,
 * so before its date it asks first: a second tap would add that pay too.
 */
export function ReceiveButton({ variant, ...pay }: Props & Pick<ButtonProps, "variant">) {
  const { a, today } = pay;
  const [open, setOpen] = useState(false);
  const { offline } = useConnection();
  return (
    <>
      {a.next_date > today ? (
        <Button type="button" variant="outline" aria-haspopup="dialog" disabled={offline} onClick={() => setOpen(true)}>
          Received
        </Button>
      ) : (
        <ActionForm action={receiveAllowance}>
          <input type="hidden" name="id" value={a.id} />
          <input type="hidden" name="next_date" value={a.next_date} />
          <SubmitButton variant={variant} pendingText="Adding…">Received</SubmitButton>
        </ActionForm>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={`Receive ${a.name} early?`}>
        <ReceiveForm {...pay} />
      </Modal>
    </>
  );
}
