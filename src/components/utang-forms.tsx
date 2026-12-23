import { renameUtang } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";

export const DELETE_UTANG_NOTE =
  "Removes it and its installments. Wallet balances from past payments stay as they are; undo payments first if you want them back. If it came from spending you logged and nothing is paid yet, that spending is removed too.";

export function RenameUtangForm({ id, title }: { id: string; title: string }) {
  return (
    <ActionForm action={renameUtang} success="Renamed" className="flex gap-2">
      <input type="hidden" name="id" value={id} />
      <Input name="title" defaultValue={title} aria-label="Name" required maxLength={100} />
      <SubmitButton variant="outline">Save</SubmitButton>
    </ActionForm>
  );
}
