"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <Card className="grid gap-3">
      <p className="font-medium">That did not work.</p>
      <p className="text-sm text-muted-foreground">{error.message || "Something went wrong."}</p>
      <Button variant="outline" onClick={reset}>
        Go back
      </Button>
    </Card>
  );
}
