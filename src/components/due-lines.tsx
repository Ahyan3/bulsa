import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { DueBadge } from "@/components/due-badge";

/** The top of a card for something to pay: always two lines, so these cards start the same. */
export function DueLines({
  title,
  lender,
  detail,
  amount,
  date,
  today,
  href,
}: {
  title: string;
  /** Whose logo it shows. */
  lender: string;
  detail: string;
  amount: React.ReactNode;
  /** The next due, when there is one. */
  date?: string;
  today: string;
  /** Opens when any of it is tapped, except a button in `amount`. */
  href?: string;
}) {
  return (
    <div className="relative flex items-center gap-3">
      <BrandLogo name={lender} />
      <div className="grid min-w-0 flex-1 gap-1">
        <div className="flex items-baseline justify-between gap-3">
          {href ? (
            <Link href={href} className="truncate font-medium after:absolute after:inset-0">{title}</Link>
          ) : (
            <p className="truncate font-medium">{title}</p>
          )}
          {typeof amount === "string" ? <p className="shrink-0 font-semibold tabular">{amount}</p> : amount}
        </div>
        <div className="flex min-h-5 items-center justify-between gap-3">
          <p className="truncate text-xs text-muted-foreground">{detail}</p>
          {date && <DueBadge date={date} today={today} />}
        </div>
      </div>
    </div>
  );
}
