"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeQuickSwitch } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const items = [
  { href: "/", label: "Home", icon: "M3 11 12 4l9 7M5 9.5V20h5v-6h4v6h5V9.5" },
  { href: "/utang", label: "Utang", icon: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" },
  { href: "/bills", label: "Bills", icon: "M20 11.5a8 8 0 1 0-2.3 6.1M20 5v6.5h-6.5M12 8v4.5l3 1.5" },
  { href: "/wallets", label: "Wallets", icon: "M19 8V5H5a2 2 0 0 0 0 4h15v11H5a2 2 0 0 1-2-2V7M16 14.5h.01" },
  { href: "/activity", label: "Activity", icon: "M7 20V5M3.5 8.5 7 5l3.5 3.5M17 4v15M13.5 15.5 17 19l3.5-3.5" },
  { href: "/allowance", label: "Allowance", icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M12 12.5v5M9.5 15h5" },
];

const PERSON = "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5a7.5 7.5 0 0 1 15 0";
const side = (active: boolean) =>
  cn("lg:h-10 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-md lg:px-3 lg:text-sm", active ? "lg:bg-primary/10" : "lg:hover:bg-muted lg:hover:text-foreground");

/** A bar along the bottom on phones, a sidebar on a computer. */
export function Nav() {
  const path = usePathname();
  const onProfile = path.startsWith("/profile");
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:right-auto lg:top-0 lg:flex lg:w-60 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-t-0 lg:bg-card lg:p-3"
    >
      <Link href="/" className="mb-5 mt-3 hidden items-center gap-2.5 px-3 text-xl font-bold tracking-tight lg:flex">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" width={32} height={32} />
        Bulsa
      </Link>
      <ul className="mx-auto grid max-w-lg grid-cols-6 lg:mx-0 lg:max-w-none lg:grid-cols-1 lg:gap-1">
        {items.map((it) => {
          const active = it.href === "/" ? path === "/" : path.startsWith(it.href);
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium",
                  active ? "text-primary" : "text-muted-foreground",
                  side(active),
                )}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-6 w-6 lg:h-5 lg:w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={active ? 2.25 : 1.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d={it.icon} />
                </svg>
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto hidden items-center gap-1 pt-3 lg:flex">
        <Link
          href="/profile"
          aria-current={onProfile ? "page" : undefined}
          className={cn("flex flex-1 items-center font-medium", side(onProfile), onProfile ? "text-primary" : "text-muted-foreground")}
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={onProfile ? 2.25 : 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={PERSON} />
          </svg>
          Profile
        </Link>
        <ThemeQuickSwitch />
      </div>
    </nav>
  );
}
