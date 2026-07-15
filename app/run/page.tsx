import { Suspense } from "react";
import { RunView } from "@/components/run-view";

export const dynamic = "force-dynamic";

export default function RunPage() {
  return (
    <Suspense fallback={<div className="p-10 text-sm text-muted-foreground">Loading…</div>}>
      <RunView />
    </Suspense>
  );
}
