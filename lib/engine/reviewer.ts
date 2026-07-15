// Reviewer interaction (Project Brief §7).
//
// The reviewer talks to the report in plain language — "change the fee item to
// needs review", "add a note that I called the provider", "regenerate". We use
// the Claude CLI to turn the message into a structured action, apply it, and
// return a friendly reply. The tool still never approves/denies.

import "server-only";
import { z } from "zod";
import { runClaude } from "../claude/cli";
import { writeReportPackage } from "./report";
import type { CriterionStatus, Report } from "./types";

const ActionSchema = z.object({
  reply: z.string(),
  action: z.enum(["note", "set-status", "regenerate", "answer"]),
  criterionId: z.string().nullable(),
  status: z.enum(["met", "not-met", "needs-review"]).nullable(),
  note: z.string().nullable(),
});

const JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "action", "criterionId", "status", "note"],
  properties: {
    reply: { type: "string" },
    action: { type: "string", enum: ["note", "set-status", "regenerate", "answer"] },
    criterionId: { type: ["string", "null"] },
    status: { type: ["string", "null"], enum: ["met", "not-met", "needs-review", null] },
    note: { type: ["string", "null"] },
  },
};

function buildPrompt(report: Report, message: string): string {
  const findings = report.findings
    .map((f) => `  - id: ${f.id} · "${f.label}" · currently ${f.status}`)
    .join("\n");
  return `You are the assistant behind a pre-approval verification report. The
reviewer is talking to you in plain language. Interpret their message into ONE
structured action. You never approve or deny — a human decides.

Report summary:
  participant: ${report.request.participantName ?? "—"}
  category: ${report.categoryLabel}
  provider: ${report.request.provider ?? "—"}
  outcome: ${report.outcome.signal} — ${report.outcome.headline}
Website findings you can act on:
${findings}

Actions:
- "set-status": the reviewer wants to change a criterion's status. Set
  criterionId to the matching finding id and status to met/not-met/needs-review.
- "note": the reviewer wants to add a note to the report. Put it in "note".
- "regenerate": the reviewer wants the report document rebuilt.
- "answer": the reviewer is just asking a question — answer it in "reply" using
  only what the report shows; do not invent facts.

Always write a short, warm "reply" confirming what you did or answering. If the
message is ambiguous about which item, use "answer" and ask which one.

Reviewer message: "${message}"`;
}

export interface ReviewerResult {
  reply: string;
  report: Report;
  changed: boolean;
}

export async function handleReviewerMessage(
  report: Report,
  message: string,
  packageDir: string,
): Promise<ReviewerResult> {
  const result = await runClaude(
    { prompt: buildPrompt(report, message), jsonSchema: JSON_SCHEMA, timeoutMs: 90_000 },
    ActionSchema,
  );
  const act = result.data;
  let changed = false;

  if (act.action === "set-status" && act.criterionId && act.status) {
    const f = report.findings.find((x) => x.id === act.criterionId);
    if (f && f.status !== act.status) {
      const from = f.status;
      f.status = act.status as CriterionStatus;
      report.reviewerNotes.push(`Reviewer changed "${f.label}" from ${from} to ${act.status}.`);
      recomputeOutcome(report);
      changed = true;
    }
  } else if (act.action === "regenerate") {
    changed = true; // re-write below
  }

  // A note may accompany any action (e.g. "change X to needs review AND note Y").
  if (act.note && act.note.trim()) {
    report.reviewerNotes.push(act.note.trim());
    changed = true;
  }

  if (changed) writeReportPackage(packageDir, report);
  return { reply: act.reply, report, changed };
}

/** Keep the at-a-glance signal consistent after a manual status change. */
function recomputeOutcome(report: Report): void {
  const criticalMiss = report.findings.some((f) => f.critical && f.status === "not-met");
  const anyNotMet = report.findings.some((f) => f.status === "not-met");
  const met = report.findings.filter((f) => f.status === "met").length;
  const needsReview = report.findings.filter((f) => f.status === "needs-review").length;
  if (criticalMiss) {
    report.outcome.signal = "attention";
  } else if (met === 0 && needsReview > 0) {
    report.outcome.signal = "cannot-verify";
  } else if (anyNotMet) {
    report.outcome.signal = "attention";
  } else {
    report.outcome.signal = "clear";
  }
}
