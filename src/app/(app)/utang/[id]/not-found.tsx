import { NotFoundCard } from "@/components/not-found-card";

export default function UtangNotFound() {
  return <NotFoundCard title="Utang not found" text="It may have been deleted." href="/payments#utang" action="See all utang" />;
}
