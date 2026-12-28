"use client";

import { createContext, use, useState } from "react";
import type { MonthProjection } from "@/lib/projection";

type Picked = {
  /** The month tapped in Dues by month. Null until one is tapped, and after going back to today. */
  picked: string | null;
  setPicked: (month: string | null) => void;
  projections: MonthProjection[];
};

const PickedMonth = createContext<Picked>({ picked: null, setPicked: () => {}, projections: [] });

/** Lets a bar in Dues by month change the safe-to-spend card at the top. */
export function PickedMonthProvider({ projections, children }: { projections: MonthProjection[]; children: React.ReactNode }) {
  const [picked, setPicked] = useState<string | null>(null);
  return <PickedMonth value={{ picked, setPicked, projections }}>{children}</PickedMonth>;
}

export function usePickedMonth() {
  const { picked, setPicked, projections } = use(PickedMonth);
  // Undefined when nothing is tapped, for a month that is already over, and once the month's last payment is made.
  return { picked, setPicked, projections, projection: projections.find((p) => p.month === picked) };
}
