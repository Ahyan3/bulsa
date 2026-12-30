"use client";

import { useEffect } from "react";

export type AppDue = { date: string; centavos: number; name: string };

declare global {
  interface Window {
    /** Added by the Android app (android/), absent in browsers. */
    BulsaApp?: {
      syncDues(json: string): void;
      /** From version 1.4. "none": the phone has no screen lock. */
      lockState?(): "on" | "off" | "none";
      setLock?(on: boolean): void;
    };
  }
}

export function AppBridge({ dues }: { dues: AppDue[] }) {
  const json = JSON.stringify(dues);
  useEffect(() => window.BulsaApp?.syncDues(json), [json]);
  return null;
}
