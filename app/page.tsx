import { loadQueue } from "@/lib/reports";
import { QueueBoard } from "@/components/queue-board";
import { SignalDot } from "@/components/signal";

export const dynamic = "force-dynamic";

export default function Home() {
  const queue = loadQueue();
  const done = queue.filter((q) => q.hasReport);
  const bySignal = {
    clear: done.filter((q) => q.report?.outcome.signal === "clear").length,
    attention: done.filter((q) => q.report?.outcome.signal === "attention").length,
    "cannot-verify": done.filter((q) => q.report?.outcome.signal === "cannot-verify").length,
  };
  const totalCost = done.reduce((s, q) => s + (q.report?.telemetry.costUsd ?? 0), 0);

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <header className="mb-10">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-lg bg-brand text-brand-foreground font-black">
            P
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">
              Preflight
              <span className="font-normal text-muted-foreground"> · pre-approval website verification</span>
            </h1>
            <p className="text-xs text-muted-foreground">
              Reads an application → researches the provider site → captures date-stamped evidence → hands you a report.
              A human always makes the final approve/deny decision.
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2 text-xs">
          <Stat label="Applications" value={`${done.length}/${queue.length}`} />
          <Stat label="Clear" value={String(bySignal.clear)} tone="ok" />
          <Stat label="Attention" value={String(bySignal.attention)} tone="warn" />
          <Stat label="Cannot verify" value={String(bySignal["cannot-verify"])} tone="danger" />
          <Stat label="Total CLI cost" value={`$${totalCost.toFixed(2)}`} />
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-card px-2.5 py-1.5 text-muted-foreground ring-1 ring-border">
            <span className="size-1.5 rounded-full bg-brand animate-pulse" />
            Powered by your Claude Code CLI · no API key
          </span>
        </div>
      </header>

      <QueueBoard
        queue={queue.map((q) => ({
          id: q.id,
          sampleFile: q.sampleFile,
          title: q.title,
          hasReport: q.hasReport,
          signal: q.report?.outcome.signal ?? null,
          headline: q.report?.outcome.headline ?? null,
          category: q.report?.categoryLabel ?? null,
          provider: q.report?.request.provider ?? null,
          rateVerdict: q.report?.rate.verdict ?? null,
          met: q.report?.findings.filter((f) => f.status === "met").length ?? 0,
          total: q.report?.findings.length ?? 0,
          flags: q.report?.outcome.flags ?? [],
          cost: q.report?.telemetry.costUsd ?? null,
        }))}
      />

      <footer className="mt-12 flex items-center gap-2 text-xs text-muted-foreground">
        <SignalDot signal="clear" /> clear
        <SignalDot signal="attention" /> attention
        <SignalDot signal="cannot-verify" /> cannot verify
        <span className="ml-auto">
          Evidence is date-stamped, URL-labeled, and SHA-256 hashed for the audit file.
        </span>
      </footer>
    </main>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" | "danger" }) {
  const toneClass =
    tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : tone === "danger" ? "text-danger" : "text-foreground";
  return (
    <span className="inline-flex items-center gap-2 rounded-md bg-card px-2.5 py-1.5 ring-1 ring-border">
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-semibold tabular-nums ${toneClass}`}>{value}</span>
    </span>
  );
}
