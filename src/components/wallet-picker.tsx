import { LogoPicker, type LogoOption } from "@/components/logo-picker";
import { formatPeso } from "@/lib/money";
import type { Wallet } from "@/lib/types";

/**
 * Wallets with their logo and balance. `need`: marks the ones that can't cover this amount.
 * `none`: adds a last option, value "none", for money that didn't come from a wallet here.
 * `extra`: more options after the wallets.
 */
export function WalletPicker({
  wallets,
  name = "wallet_id",
  need = 0,
  none,
  extra = [],
  ...props
}: { wallets: Wallet[]; name?: string; need?: number; none?: string; extra?: LogoOption[] } & Omit<React.ComponentProps<typeof LogoPicker>, "name" | "options">) {
  return (
    <LogoPicker
      {...props}
      name={name}
      options={[
        ...wallets.map((w) => ({
          value: w.id,
          label: w.name,
          detail: formatPeso(w.balance_centavos),
          cash: w.type === "cash",
          short: w.balance_centavos < need,
        })),
        ...extra,
        ...(none ? [{ value: "none", label: none, blank: true }] : []),
      ]}
    />
  );
}
