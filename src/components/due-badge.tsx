"use client";

import { Badge } from "@/components/ui/badge";
import { useToday } from "@/lib/connection";
import { addDays, formatDate, relativeDue } from "@/lib/dates";

/** "tomorrow", "in 3 days", counted from this device's today, so a saved page doesn't go stale. */
export function RelativeDue({ date, today }: { date: string; today: string }) {
  return relativeDue(date, useToday(today));
}

/** Due date, colored by how close it is: red when late, amber within 3 days. */
export function DueBadge({ date, today: serverToday }: { date: string; today: string }) {
  const today = useToday(serverToday);
  return (
    <Badge tone={date < today ? "danger" : date <= addDays(today, 3) ? "warn" : "default"}>
      {formatDate(date)} · {relativeDue(date, today)}
    </Badge>
  );
}
