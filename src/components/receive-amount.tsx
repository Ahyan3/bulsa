import { receiveAllowance } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { AmountButton } from "@/components/amount-button";
import { SubmitButton } from "@/components/submit-button";
import { Input, Label } from "@/components/ui/input";
import { formatDate } from "@/lib/dates";
import { centavosToInput, formatPeso } from "@/lib/money";

/** What a payday pays. Tapping it receives a different amount this time, for pay that isn't the same every time. */
export function ReceiveAmount({ a, amount, className }: { a: { id: string; name: string; next_date: string }; amount: number; className?: string }) {
  return (
    <AmountButton amount={formatPeso(amount)} label={`${formatPeso(amount)}. Receive a different amount for ${a.name}`} title={`Receive ${a.name}`} className={className}>
      <ActionForm action={receiveAllowance} className="grid gap-3">
        <input type="hidden" name="id" value={a.id} />
        <input type="hidden" name="next_date" value={a.next_date} />
        <Label>
          Amount received (₱)
          <Input key={`${a.next_date}-${amount}`} name="amount" inputMode="decimal" required defaultValue={centavosToInput(amount)} className="tabular" />
        </Label>
        <p className="text-xs text-muted-foreground">Only for {formatDate(a.next_date)}. Your usual pay doesn&apos;t change.</p>
        <SubmitButton pendingText="Adding…">Received</SubmitButton>
      </ActionForm>
    </AmountButton>
  );
}
