"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { StatusChip, SignalPill } from "@/components/signal";
import type { CriterionFinding, EvidenceCapture, ProgressEvent, Report } from "@/lib/engine/types";

function slugFor(file: string): string {
  return file.replace(/\.pdf$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

interface LogLine {
  kind: "phase" | "log" | "claude" | "error" | "nav";
  text: string;
}

export function RunView() {
  const params = useSearchParams();
  const file = params.get("file") ?? "";
  const id = slugFor(file);

  const [phase, setPhase] = useState("Starting…");
  const [log, setLog] = useState<LogLine[]>([]);
  const [findings, setFindings] = useState<CriterionFinding[]>([]);
  const [evidence, setEvidence] = useState<EvidenceCapture[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [cost, setCost] = useState(0);
  const [running, setRunning] = useState(true);
  const started = useRef(false);
  const logEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!file || started.current) return;
    started.current = true;

    (async () => {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file }),
      });
      if (!res.body) {
        setLog((l) => [...l, { kind: "error", text: "No response stream." }]);
        setRunning(false);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n\n")) !== -1) {
          const chunk = buf.slice(0, nl);
          buf = buf.slice(nl + 2);
          const line = chunk.replace(/^data: /, "").trim();
          if (!line) continue;
          try {
            handle(JSON.parse(line) as ProgressEvent);
          } catch {
            /* ignore */
          }
        }
      }
      setRunning(false);
    })();

    function handle(ev: ProgressEvent) {
      switch (ev.type) {
        case "phase":
          setPhase(ev.phase);
          setLog((l) => [...l, { kind: "phase", text: ev.detail ? `${ev.phase} · ${ev.detail}` : ev.phase }]);
          break;
        case "navigating":
          setLog((l) => [...l, { kind: "nav", text: `→ ${ev.url}` }]);
          break;
        case "extracted":
          setLog((l) => [
            ...l,
            { kind: "log", text: `${ev.application.category} · ${ev.application.provider ?? "?"} · ${ev.application.requestedItem ?? "?"} · ${ev.application.statedFee ?? "no fee"}` },
          ]);
          break;
        case "log":
          setLog((l) => [...l, { kind: "log", text: ev.message }]);
          break;
        case "claude":
          setCost((c) => c + ev.costUsd);
          setLog((l) => [...l, { kind: "claude", text: `claude:${ev.label} — $${ev.costUsd.toFixed(4)} · ${(ev.durationMs / 1000).toFixed(1)}s` }]);
          break;
        case "captured":
          setEvidence((e) => [...e, ev.capture]);
          break;
        case "criterion":
          setFindings((f) => [...f.filter((x) => x.id !== ev.finding.id), ev.finding]);
          break;
        case "error":
          setLog((l) => [...l, { kind: "error", text: ev.message }]);
          break;
        case "done":
          setReport(ev.report);
          setPhase("Done");
          break;
      }
    }
  }, [file]);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [log]);

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-8">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <Link href="/" className="text-xs text-muted-foreground hover:text-foreground">
            ← Queue
          </Link>
          <h1 className="mt-1 text-lg font-bold">{file.replace(/\.pdf$/i, "").replace(/---/g, " — ")}</h1>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground tabular-nums">${cost.toFixed(4)}</span>
          {report ? (
            <SignalPill signal={report.outcome.signal} />
          ) : (
            <span className="inline-flex items-center gap-2 rounded-full bg-brand/10 px-3 py-1 text-xs text-brand">
              <span className="size-2 animate-pulse rounded-full bg-brand" />
              {phase}
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.1fr]">
        {/* Live console */}
        <section className="rounded-xl border border-border bg-[#0c1016] p-4">
          <div className="mb-2 flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-danger/70" />
            <span className="size-2.5 rounded-full bg-warn/70" />
            <span className="size-2.5 rounded-full bg-ok/70" />
            <span className="ml-2 text-xs text-muted-foreground">claude code · headless</span>
          </div>
          <div className="h-[26rem] overflow-y-auto font-mono text-xs leading-relaxed">
            {log.map((l, i) => (
              <div
                key={i}
                className={
                  l.kind === "phase"
                    ? "mt-2 font-semibold text-brand"
                    : l.kind === "claude"
                      ? "text-sky-400/80"
                      : l.kind === "error"
                        ? "text-danger"
                        : l.kind === "nav"
                          ? "text-emerald-400/80"
                          : "text-muted-foreground"
                }
              >
                {l.kind === "phase" ? "▸ " : "  "}
                {l.text}
              </div>
            ))}
            {running && <div className="mt-1 animate-pulse text-brand">▍</div>}
            <div ref={logEnd} />
          </div>
        </section>

        {/* Live findings + evidence */}
        <section className="space-y-4">
          <div className="rounded-xl border border-border bg-card p-4">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Website checks
            </h2>
            <div className="space-y-2">
              {findings.length === 0 && <p className="text-xs text-muted-foreground">Waiting for verdicts…</p>}
              {findings.map((f) => (
                <div key={f.id} className="flex items-center justify-between gap-3 rounded-lg bg-secondary/40 px-3 py-2">
                  <span className="text-sm">{f.label}</span>
                  <StatusChip status={f.status} />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Evidence captured
            </h2>
            <div className="grid grid-cols-3 gap-2">
              {evidence.length === 0 && <p className="col-span-3 text-xs text-muted-foreground">No captures yet…</p>}
              {evidence.map((e, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={i}
                  src={`/api/evidence/${id}/${e.file}`}
                  alt={e.label}
                  className="aspect-video w-full rounded-md border border-border object-cover object-top"
                />
              ))}
            </div>
          </div>

          {report && (
            <Link
              href={`/review/${id}`}
              className="inline-flex w-full items-center justify-center rounded-lg bg-brand py-2.5 text-sm font-semibold text-brand-foreground transition hover:brightness-110"
            >
              View full report →
            </Link>
          )}
        </section>
      </div>
    </main>
  );
}
