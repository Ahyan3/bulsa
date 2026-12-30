import { Suspense } from "react";
import { AppSync } from "@/components/app-sync";
import { ConnectionBar } from "@/components/connection";
import { PageLoading } from "@/components/loading";
import { Nav } from "@/components/nav";
import { Toaster } from "@/components/toast";
import { WaitingSync } from "@/components/waiting-sync";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Phones: one column over a bottom bar. From lg: the bar moves to the left and pages use the width. */}
      <div className="lg:pl-60">
        <main className="mx-auto max-w-lg px-4 pb-24 pt-6 lg:max-w-7xl lg:px-8 lg:pb-12 lg:pt-8">
          <ConnectionBar />
          <Suspense fallback={null}>
            <WaitingSync />
          </Suspense>
          <Suspense fallback={<PageLoading />}>{children}</Suspense>
        </main>
      </div>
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
