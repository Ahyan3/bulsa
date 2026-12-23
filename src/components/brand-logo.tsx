import { badgeColor, brandFor, initials } from "@/lib/brands";
import { cn } from "@/lib/utils";

const SIZES = { sm: "h-6 w-6 rounded-md text-[0.6rem]", md: "h-10 w-10 rounded-xl text-sm", lg: "h-12 w-12 rounded-xl text-base" };

/** Logo of a bank, e-wallet or lender, found by name. Unknown names get their initials; cash gets a bill. */
export function BrandLogo({ name, cash, size = "md", className }: { name: string; cash?: boolean; size?: keyof typeof SIZES; className?: string }) {
  const box = cn("inline-flex shrink-0 items-center justify-center overflow-hidden", SIZES[size], className);
  const brand = cash ? null : brandFor(name);
  if (brand)
    return (
      <span aria-hidden className={cn(box, "bg-white ring-1 ring-black/10 dark:ring-white/15")}>
        {/* Small local files: next/image would only add a resize request for each. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/brands/${brand.slug}.png`} alt="" width={144} height={144} decoding="async" className="h-full w-full object-contain" />
      </span>
    );
  if (cash)
    return (
      <span aria-hidden className={cn(box, "bg-emerald-700 text-white")}>
        <svg viewBox="0 0 24 24" className="h-3/5 w-3/5" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="2.5" y="6" width="19" height="12" rx="2" />
          <circle cx="12" cy="12" r="2.5" />
          <path d="M6 12h.01M18 12h.01" strokeLinecap="round" />
        </svg>
      </span>
    );
  return (
    <span aria-hidden className={cn(box, "font-bold text-white")} style={{ backgroundColor: badgeColor(name) }}>
      {initials(name)}
    </span>
  );
}
