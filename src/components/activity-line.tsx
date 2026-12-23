import { BrandLogo } from "@/components/brand-logo";
import { activityIcon, activityText, type ActivityRow } from "@/lib/activity";
import { formatPeso } from "@/lib/money";
import type { Wallet } from "@/lib/types";

/** One entry in a list of activity. `inWallet`: seen from that wallet, so a transfer shows as money in or out. */
export function ActivityLine({
  t,
  wallets,
  date,
  inWallet,
  children,
}: {
  t: ActivityRow;
  wallets: Map<string, Wallet>;
  date?: string;
  inWallet?: string;
  children?: React.ReactNode;
}) {
  const icon = activityIcon(t, wallets);
  const { label, details } = activityText(t, wallets);
  const incoming = t.type === "income" || (t.type === "transfer" && inWallet != null && t.to_wallet_id === inWallet);
  const sign = incoming ? "+" : t.type === "transfer" && !inWallet ? "" : "−";
  const under = [date, details].filter(Boolean).join(" · ");
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      {icon && "emoji" in icon ? (
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-lg">{icon.emoji}</span>
      ) : icon ? (
        <BrandLogo name={icon.brand} cash={icon.cash} />
      ) : (
        <span aria-hidden className="h-10 w-10 shrink-0 rounded-xl bg-muted" />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{label}</p>
        {under && <p className="truncate text-xs text-muted-foreground">{under}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <span className={`text-sm font-semibold tabular ${incoming ? "text-emerald-700 dark:text-emerald-400" : ""}`}>
          {sign}
          {formatPeso(t.amount_centavos)}
        </span>
        {children}
      </div>
    </div>
  );
}
