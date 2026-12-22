"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <Card className="grid gap-3" role="alert">
      <div>
        <h1 className="font-semibold">Couldn&apos;t load this page</h1>
        <p className="text-sm text-muted-foreground">Your data is safe. Check your connection, then try again.</p>
      </div>
      <Button onClick={() => retry()}>Try again</Button>
    </Card>
  );
}
