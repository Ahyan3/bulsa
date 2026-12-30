"use client";

import { useState } from "react";
import { setWalletBalance } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { BrandLogo } from "@/components/brand-logo";
import { SubmitButton } from "@/components/submit-button";
import { Input, Label } from "@/components/ui/input";
import { centavosToInput, formatPeso, parsePeso } from "@/lib/money";
import { EXPENSE_CATEGORIES, FIX_ONLY, type Wallet } from "@/lib/types";

/** Set a wallet's balance to what its app shows. When it is lower, it asks what the difference was for and logs it as spending. */
export function BalanceForm({ wallet: w, label = w.name }: { wallet: Wallet; label?: string }) {
  return (
    <ActionForm action={setWalletBalance} success={`${w.name} balance updated`}>
      <input type="hidden" name="id" value={w.id} />
      <input type="hidden" name="was" value={w.balance_centavos} />
      {/* Starts over once the balance is saved. */}
      <Fields key={w.balance_centavos} wallet={w} label={label} />
    </ActionForm>
  );
}

function Fields({ wallet: w, label }: { wallet: Wallet; label: string }) {
  const [typed, setTyped] = useState<number | null>(w.balance_centavos);
  const [what, setWhat] = useState("");
  const gone = typed == null ? 0 : w.balance_centavos - typed;

  return (
    <div className="grid gap-3">
      <Label>
        <span className="flex items-center gap-2">
          <BrandLogo name={w.name} cash={w.type === "cash"} size="sm" />
          {label}
        </span>
        <span className="flex gap-2">
          <Input
            name="balance"
            inputMode="decimal"
            defaultValue={centavosToInput(w.balance_centavos)}
            onChange={(e) => setTyped(parsePeso(e.target.value))}
            className="font-normal tabular"
          />
          {gone <= 0 && <SubmitButton variant="outline">Update</SubmitButton>}
        </span>
      </Label>
      {gone > 0 && (
        <div className="grid gap-3 rounded-xl border border-border p-3">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">
              {formatPeso(gone)} less. What was it for?
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {[...EXPENSE_CATEGORIES, { name: FIX_ONLY, emoji: "✏️" }].map((c) => (
                <label
                  key={c.name}
                  className={`press flex min-h-14 cursor-pointer items-center justify-center rounded-xl border border-border bg-background px-1 py-1.5 text-center text-xs font-medium has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-2 has-focus-visible:ring-ring ${c.name === FIX_ONLY ? "col-span-3 min-h-11 gap-2" : "flex-col"}`}
                >
                  <input type="radio" name="what_for" value={c.name} required checked={what === c.name} onChange={() => setWhat(c.name)} className="sr-only" />
                  <span aria-hidden className="text-lg leading-tight">{c.emoji}</span>
                  {c.name === FIX_ONLY ? "Not spending, just fix the balance" : c.name}
                </label>
              ))}
            </div>
          </fieldset>
          {what !== FIX_ONLY && (
            <Label>
              Note
              <Input name="note" maxLength={200} placeholder="Optional" className="font-normal" />
            </Label>
          )}
          <p className="text-xs text-muted-foreground">
            {what === FIX_ONLY
              ? "Pick this if you moved the money to another wallet or the old balance was wrong."
              : "Paid an utang or a bill with it? Use Mark paid on Home instead, so the due is cleared too."}
          </p>
          <SubmitButton>{what && what !== FIX_ONLY ? `Update and log ${formatPeso(gone)}` : "Update balance"}</SubmitButton>
        </div>
      )}
    </div>
  );
}
