"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SignalPill } from "@/components/signal";
import { cn } from "@/lib/utils";
import type { RateVerdict, Report } from "@/lib/engine/types";

export interface QueueCard {
  id: string;
  sampleFile: string;
  title: string;
  hasReport: boolean;
  signal: Report["outcome"]["signal"] | null;
  headline: string | null;
  category: string | null;
  provider: string | null;
  rateVerdict: RateVerdict | null;
  met: number;
  total: number;
  flags: string[];
  cost: number | null;
}

const RATE_LABEL: Record<RateVerdict, { label: string; tone: string }> = {
  matches: { label: "rate matches", tone: "text-ok" },
  differs: { label: "rate differs", tone: "text-warn" },
  "not-published": { label: "rate not published", tone: "text-muted-foreground" },
  "not-applicable": { label: "no rate", tone: "text-muted-foreground" },
};

export function QueueBoard({ queue }: { queue: QueueCard[] }) {
  const router = useRouter();
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {queue.map((c) => (
        <div
          key={c.id}
          className={cn(
            "group relative flex flex-col rounded-xl border border-border bg-card p-4 transition",
            "hover:border-brand/40 hover:shadow-[0_0_0_1px] hover:shadow-brand/20",
          )}
        >
          <div className="mb-2 flex items-start justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {c.category ?? "not yet run"}
            </span>
            {c.signal && <SignalPill signal={c.signal} />}
          </div>

          <h3 className="text-sm font-semibold leading-snug">{c.title}</h3>
          {c.provider && <p className="mt-0.5 text-xs text-muted-foreground">{c.provider}</p>}

          {c.hasReport ? (
            <>
              <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{c.headline}</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                <span className="text-muted-foreground">
                  <span className="font-semibold text-foreground">{c.met}</span>/{c.total} checks met
                </span>
                {c.rateVerdict && (
                  <span className={RATE_LABEL[c.rateVerdict].tone}>{RATE_LABEL[c.rateVerdict].label}</span>
                )}
                {c.cost != null && <span className="text-muted-foreground">${c.cost.toFixed(2)}</span>}
              </div>
              {c.flags.length > 0 && (
                <div className="mt-2 rounded-md bg-danger/10 px-2 py-1 text-[11px] text-danger">
                  ⚑ {c.flags[0]}
                </div>
              )}
            </>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              Not yet verified. Run it to research the site and capture evidence.
            </p>
          )}

          <div className="mt-4 flex items-center gap-2">
            {c.hasReport && (
              <Link
                href={`/review/${c.id}`}
                className="inline-flex items-center rounded-md bg-secondary px-2.5 py-1.5 text-xs font-medium text-secondary-foreground transition hover:bg-secondary/80"
              >
                Open report →
              </Link>
            )}
            <button
              onClick={() => router.push(`/run?file=${encodeURIComponent(c.sampleFile)}`)}
              className={cn(
                "inline-flex items-center rounded-md px-2.5 py-1.5 text-xs font-medium transition",
                c.hasReport
                  ? "text-muted-foreground hover:text-foreground"
                  : "bg-brand text-brand-foreground hover:brightness-110",
              )}
            >
              {c.hasReport ? "Re-run" : "Run verification"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
