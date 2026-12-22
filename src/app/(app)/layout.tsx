import { Suspense } from "react";
import { AppSync } from "@/components/app-sync";
import { Nav } from "@/components/nav";

function Loading() {
  return (
    <div className="grid gap-4" aria-busy="true">
      <div className="h-8 w-32 animate-pulse rounded bg-muted" />
      <div className="h-28 animate-pulse rounded-xl bg-muted" />
      <div className="h-20 animate-pulse rounded-xl bg-muted" />
      <div className="h-20 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <main className="mx-auto max-w-lg px-4 pb-24 pt-6">
        <Suspense fallback={<Loading />}>{children}</Suspense>
      </main>
      <Suspense fallback={null}>
        <Nav />
      </Suspense>
      <Suspense fallback={null}>
        <AppSync />
      </Suspense>
    </>
  );
}
