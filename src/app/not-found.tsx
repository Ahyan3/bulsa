import { NotFoundCard } from "@/components/not-found-card";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center p-6">
      <NotFoundCard title="Page not found" text="That address doesn't exist in Bulsa." href="/" action="Go to Home" />
    </main>
  );
}
