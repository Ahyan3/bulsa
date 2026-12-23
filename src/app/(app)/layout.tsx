import { Suspense } from "react";
import { AppSync } from "@/components/app-sync";
import { ConnectionBar } from "@/components/connection";
import { PageLoading } from "@/components/loading";
import { Nav } from "@/components/nav";
import { Toaster } from "@/components/toast";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <main className="mx-auto max-w-lg px-4 pb-24 pt-3">
        <ConnectionBar />
        <Suspense fallback={<PageLoading />}>{children}</Suspense>
      </main>
      <Toaster />
      <Suspense fallback={null}>
        <Nav />
      </Suspense>
      <Suspense fallback={null}>
        <AppSync />
      </Suspense>
    </>
  );
}
