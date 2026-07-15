// Presentational helpers for the at-a-glance outcome signal and per-criterion
// status. Pure components — safe in both server and client trees.

import { cn } from "@/lib/utils";
import type { CriterionStatus, Report } from "@/lib/engine/types";

type Signal = Report["outcome"]["signal"];

const SIGNAL_META: Record<Signal, { label: string; dot: string; ring: string; text: string }> = {
  clear: { label: "Clear", dot: "bg-ok", ring: "ring-ok/30", text: "text-ok" },
  attention: { label: "Attention", dot: "bg-warn", ring: "ring-warn/30", text: "text-warn" },
  "cannot-verify": { label: "Cannot verify", dot: "bg-danger", ring: "ring-danger/30", text: "text-danger" },
};

export function SignalPill({ signal, className }: { signal: Signal; className?: string }) {
  const m = SIGNAL_META[signal];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ring-1",
        "bg-card/60",
        m.ring,
        m.text,
        className,
      )}
    >
      <span className={cn("size-2 rounded-full", m.dot)} />
      {m.label}
    </span>
  );
}

export function SignalDot({ signal }: { signal: Signal }) {
  return <span className={cn("size-2.5 rounded-full", SIGNAL_META[signal].dot)} />;
}

const STATUS_META: Record<CriterionStatus, { label: string; icon: string; text: string; bg: string }> = {
  met: { label: "Met", icon: "✓", text: "text-ok", bg: "bg-ok/12" },
  "not-met": { label: "Not met", icon: "✕", text: "text-danger", bg: "bg-danger/12" },
  "needs-review": { label: "Needs review", icon: "!", text: "text-warn", bg: "bg-warn/12" },
};

export function StatusChip({ status }: { status: CriterionStatus }) {
  const m = STATUS_META[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium", m.bg, m.text)}>
      <span className="font-bold">{m.icon}</span>
      {m.label}
    </span>
  );
}
