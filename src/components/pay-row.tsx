import Link from "next/link";
import { cn } from "@/lib/utils";

/** Paying is always one row: the wallet, then the button. The same row on every card keeps the cards one size. */
export const PAY_ROW = "relative flex gap-2";

/** Stands where the pay row would be, at the same height, on a card with nothing to pay yet. */
export function PayRowNote({ className, children }: { className?: string; children: React.ReactNode }) {
  return <p className={cn("flex h-11 items-center rounded-md bg-muted px-3 text-sm text-muted-foreground", className)}><span className="truncate">{children}</span></p>;
}

export function NoWallets() {
  return (
    <PayRowNote>
      <Link href="/wallets" className="text-primary underline">Add a wallet</Link> to record payments
    </PayRowNote>
  );
}
