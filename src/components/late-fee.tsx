import { setLateFee } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { Input, Label } from "@/components/ui/input";
import { centavosToInput, formatPeso } from "@/lib/money";
import type { Installment } from "@/lib/types";

// `late_fee_centavos` is missing until its migration has run.
const feeOf = (i: Installment) => i.late_fee_centavos ?? 0;

/** Says how much of a due is a late fee. */
export function LateFeeNote({ due }: { due: Installment }) {
  if (!feeOf(due)) return null;
  return <p className="text-xs text-muted-foreground tabular">Includes {formatPeso(feeOf(due))} late fee</p>;
}

/** Add, change or remove the late fee on an unpaid due. Shown once the due is late, or while it has a fee. */
export function LateFeeForm({ due, today }: { due: Installment; today: string }) {
  const fee = feeOf(due);
  if (due.due_date >= today && !fee) return null;
  return (
    <details key={fee}>
      <summary className="-mb-2 flex min-h-9 cursor-pointer items-center text-sm font-medium text-primary">{fee ? "Change late fee" : "Add late fee"}</summary>
      <ActionForm action={setLateFee} className="mt-3 grid gap-2">
        <input type="hidden" name="installment_id" value={due.id} />
        <Label>
          Late fee (₱)
          <Input name="late_fee" inputMode="decimal" required defaultValue={fee ? centavosToInput(fee) : ""} className="tabular" />
        </Label>
        <p className="text-xs text-muted-foreground">
          {fee ? "The whole late fee so far. Enter 0 to remove it." : `Copy it from the lender's app. It is added to the ${formatPeso(due.amount_centavos)}.`}
        </p>
        <SubmitButton>Save late fee</SubmitButton>
      </ActionForm>
    </details>
  );
}
