/** Placeholder with the same shape as a page: title, one tall card, a few rows. */
export function PageLoading() {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6" role="status" aria-label="Loading">
      <div className="h-8 w-32 animate-pulse rounded-lg bg-muted lg:col-span-2" />
      <div className="h-28 animate-pulse rounded-xl bg-muted lg:h-40" />
      <div className="h-20 animate-pulse rounded-xl bg-muted" />
      <div className="h-20 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
