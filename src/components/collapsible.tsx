import { cn } from "@/lib/utils";

/** Native <details> styled as a card section; no JS needed. */
export function Collapsible({
  summary,
  children,
  open,
  className,
}: {
  summary: React.ReactNode;
  children: React.ReactNode;
  open?: boolean;
  className?: string;
}) {
  return (
    <details open={open} className={cn("group rounded-xl border border-border bg-card shadow-sm", className)}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-medium">
        {summary}
        <span className="text-muted-foreground transition-transform group-open:rotate-45 text-xl leading-none">+</span>
      </summary>
      <div className="border-t border-border p-4">{children}</div>
    </details>
  );
}
