"use client";

import { BrandLogo } from "@/components/brand-logo";
import type { WalletChoice } from "@/lib/brands";

const tile = "flex min-h-11 items-center gap-2 rounded-xl border border-border bg-background p-2 text-left text-sm font-medium";

/** Tick the banks and e-wallets you use. */
export function WalletTicks({ choices }: { choices: WalletChoice[] }) {
  return (
    <div role="group" aria-label="Wallets to add" className="grid grid-cols-2 gap-2">
      {choices.map((c) => (
        <label
          key={c.name}
          className={`${tile} press cursor-pointer has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-2 has-focus-visible:ring-ring`}
        >
          <input type="checkbox" name="wallet" value={c.name} defaultChecked={c.usual} className="peer sr-only" />
          <BrandLogo name={c.name} cash={c.type === "cash"} size="sm" />
          <span className="min-w-0 flex-1 truncate">{c.name}</span>
          <span aria-hidden className="hidden text-primary peer-checked:inline">✓</span>
        </label>
      ))}
    </div>
  );
}

/** One tap fills the name and type of the form it sits in. */
export function WalletShortcuts({ choices }: { choices: WalletChoice[] }) {
  function fill(e: React.MouseEvent<HTMLButtonElement>, c: WalletChoice) {
    const form = e.currentTarget.form;
    const name = form?.elements.namedItem("name");
    const type = form?.elements.namedItem("type");
    const balance = form?.elements.namedItem("balance");
    if (name instanceof HTMLInputElement) name.value = c.name;
    if (type instanceof RadioNodeList) type.value = c.type;
    if (balance instanceof HTMLInputElement) {
      balance.focus();
      balance.select();
    }
  }
  return (
    <div role="group" aria-label="Banks and e-wallets" className="grid grid-cols-2 gap-2">
      {choices.map((c) => (
        <button key={c.name} type="button" onClick={(e) => fill(e, c)} className={`${tile} press`}>
          <BrandLogo name={c.name} cash={c.type === "cash"} size="sm" />
          <span className="min-w-0 flex-1 truncate">{c.name}</span>
        </button>
      ))}
    </div>
  );
}
