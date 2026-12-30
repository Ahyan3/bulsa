import { cn } from "@/lib/utils";

/** Something is wrong and needs a look. What is wrong first, then what to do. */
export function Warning({ title, className, children }: { title: string; className?: string; children: React.ReactNode }) {
  return (
    <div role="alert" className={cn("grid gap-1 rounded-xl border border-amber-500/50 bg-amber-100 p-4 text-sm text-amber-950 shadow-sm dark:bg-amber-950 dark:text-amber-100", className)}>
      <p className="font-semibold">{title}</p>
      {children}
    </div>
  );
}
