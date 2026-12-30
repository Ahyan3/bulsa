"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

function subscribe(cb: () => void) {
  window.addEventListener("bulsa-lock", cb); // From the app, once the fingerprint or PIN was right.
  document.addEventListener("visibilitychange", cb); // Back from the phone's settings.
  return () => {
    window.removeEventListener("bulsa-lock", cb);
    document.removeEventListener("visibilitychange", cb);
  };
}

/** In the Android app from version 1.4. Browsers and older versions have no lockState, so nothing is shown. */
export function AppLock() {
  const state = useSyncExternalStore(subscribe, () => window.BulsaApp?.lockState?.() ?? null, () => null);
  if (!state) return null;
  const on = state === "on";
  return (
    <Card className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="font-medium">App lock{on && <span className="text-primary"> · On</span>}</p>
        <p className="text-xs text-muted-foreground">
          {state === "none"
            ? "Your phone has no screen lock. Add a PIN or fingerprint in your phone's settings first."
            : "Asks for your fingerprint or your phone's PIN when you open Bulsa, and after a minute away. Only on this phone."}
        </p>
      </div>
      {state !== "none" && (
        <Button variant="outline" className="shrink-0" onClick={() => window.BulsaApp?.setLock?.(!on)}>
          {on ? "Turn off" : "Turn on"}
        </Button>
      )}
    </Card>
  );
}
