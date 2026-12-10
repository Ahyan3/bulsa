import { createClient } from "@/lib/supabase/server";
import { centavosToInput, formatPeso } from "@/lib/money";
import { formatDate, manilaToday } from "@/lib/dates";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Collapsible } from "@/components/collapsible";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import type { Allowance, Wallet } from "@/lib/types";
import { addAllowance, deleteAllowance, receiveAllowance, setBuffer } from "../actions";

export default async function AllowancePage() {
  const supabase = await createClient();
  const today = manilaToday();
  const [allowRes, walletRes, settingsRes] = await Promise.all([
    supabase.from("allowances").select("id,wallet_id,name,amount_centavos,schedule_days,next_date").order("next_date"),
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").eq("archived", false).order("created_at"),
    supabase.from("settings").select("savings_buffer_centavos").maybeSingle(),
  ]);
  const allowances = (allowRes.data ?? []) as Allowance[];
  const wallets = (walletRes.data ?? []) as Wallet[];
  const walletName = new Map(wallets.map((w) => [w.id, w.name]));
  const buffer = settingsRes.data?.savings_buffer_centavos ?? 0;

  return (
    <div className="grid gap-4">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Allowance</h1>
        <p className="text-sm text-muted-foreground">Tap Received when it lands; the wallet goes up and the next date moves forward.</p>
      </header>

      {allowances.map((a) => (
        <Card key={a.id} className="grid gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-medium">{a.name}</p>
              <p className="text-xs text-muted-foreground">
                Into {walletName.get(a.wallet_id) ?? "a hidden wallet"} · every {a.schedule_days.join(" & ")} of the month
              </p>
            </div>
            <p className="text-lg font-semibold tabular">{formatPeso(a.amount_centavos)}</p>
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className={`text-sm ${a.next_date < today ? "text-destructive" : ""}`}>
              Next: {formatDate(a.next_date, true)}
            </p>
            <ActionForm action={receiveAllowance}>
              <input type="hidden" name="id" value={a.id} />
              <SubmitButton size="sm" pendingText="Adding…">Received</SubmitButton>
            </ActionForm>
          </div>
          <ActionForm action={deleteAllowance}>
            <input type="hidden" name="id" value={a.id} />
            <button className="text-xs text-muted-foreground hover:underline">Remove schedule</button>
          </ActionForm>
        </Card>
      ))}

      <Collapsible summary="Add allowance schedule" open={allowances.length === 0}>
        {wallets.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add a wallet first.</p>
        ) : (
          <ActionForm action={addAllowance} resetOnSuccess className="grid grid-cols-2 gap-3">
            <Label className="col-span-2">
              Name
              <Input name="name" defaultValue="Allowance" />
            </Label>
            <Label>
              Amount (₱)
              <Input name="amount" inputMode="decimal" required placeholder="2,500.00" className="tabular" />
            </Label>
            <Label>
              Goes into
              <Select name="wallet_id" defaultValue={wallets[0].id}>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </Select>
            </Label>
            <Label>
              Days of month
              <Input name="days" defaultValue="15, 30" required />
            </Label>
            <Label>
              Next date
              <Input name="next_date" type="date" required />
            </Label>
            <p className="col-span-2 text-xs text-muted-foreground">Day 30 or 31 moves to the last day in short months.</p>
            <SubmitButton className="col-span-2">Add schedule</SubmitButton>
          </ActionForm>
        )}
      </Collapsible>

      <Card className="grid gap-3">
        <div>
          <p className="font-medium">Savings buffer</p>
          <p className="text-xs text-muted-foreground">Kept aside from safe-to-spend. Now {formatPeso(buffer)}.</p>
        </div>
        <ActionForm action={setBuffer} className="flex gap-2">
          <Input name="buffer" inputMode="decimal" defaultValue={centavosToInput(buffer)} aria-label="Savings buffer" className="h-9 tabular" key={buffer} />
          <SubmitButton size="sm" variant="outline" className="h-9">Save</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
