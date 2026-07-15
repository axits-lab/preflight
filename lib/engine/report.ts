// Report assembly + package writing.
//
// Turns findings into a reviewer-ready Report: computes an at-a-glance outcome
// signal, keeps internal (non-website) attestations clearly separate from the
// tool's own website findings, and writes both machine-readable JSON and a
// human-readable Markdown report into the package directory.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type {
  ChecklistConfig,
  CriterionFinding,
  EvidenceCapture,
  ExtractedApplication,
  InternalItem,
  RateComparison,
  Report,
} from "./types";

export interface AssembleInput {
  id: string;
  sourceFile: string;
  fileSha256: string;
  app: ExtractedApplication;
  config: ChecklistConfig;
  findings: CriterionFinding[];
  rate: RateComparison;
  evidence: EvidenceCapture[];
  siteReachable: boolean;
  costUsd: number;
  durationMs: number;
  claudeCalls: number;
}

export function assembleReport(input: AssembleInput): Report {
  const { app, config, findings } = input;

  // The form's YES/NO questions are the participant's/coordinator's internal
  // attestations — the reviewer verifies these against records the website
  // cannot show. We surface them, clearly separated from our web findings.
  const internalItems: InternalItem[] = app.checklistAnswers.map((a) => ({
    question: a.question,
    applicantAnswer: a.answer,
  }));

  const criticalMisses = findings.filter((f) => f.critical && f.status === "not-met");
  const anyNotMet = findings.some((f) => f.status === "not-met");
  const met = findings.filter((f) => f.status === "met").length;
  const needsReview = findings.filter((f) => f.status === "needs-review").length;

  const flags: string[] = [];
  for (const f of criticalMisses) flags.push(`Excluded / blocked: ${f.label}`);
  if (input.rate.verdict === "differs") flags.push("Rate differs from the website");
  if (input.rate.verdict === "not-published") flags.push("Rate not published on the site");
  if (!input.siteReachable) flags.push("Provider website was unreachable");

  let signal: Report["outcome"]["signal"];
  let headline: string;
  if (criticalMisses.length > 0) {
    // A critical miss (e.g. an item on the exclusion list) dominates the
    // outcome — the reviewer must see it, even if the page was hard to read.
    signal = "attention";
    headline = `Flagged — "${criticalMisses[0].label}" likely fails; the requested item appears to be on the exclusion list. Do not approve without reviewer sign-off.`;
  } else if (!input.siteReachable || (met === 0 && needsReview > 0)) {
    signal = "cannot-verify";
    headline = input.siteReachable
      ? "Could not verify the key facts from the website — reviewer follow-up needed."
      : "The provider website could not be loaded — no website evidence gathered.";
  } else if (anyNotMet) {
    signal = "attention";
    headline = "Needs attention — one or more website checks were not met.";
  } else {
    signal = "clear";
    headline = "Website checks look clear — evidence captured for the audit file.";
  }

  return {
    id: input.id,
    generatedAt: new Date().toISOString(),
    source: { file: input.sourceFile, fileSha256: input.fileSha256 },
    category: config.category,
    categoryLabel: config.label,
    request: {
      participantName: app.participantName,
      provider: app.provider,
      requestedItem: app.requestedItem,
      url: app.url,
    },
    rate: input.rate,
    findings,
    internalItems,
    internalNote: config.internalNote,
    evidence: input.evidence,
    outcome: { signal, headline, flags },
    telemetry: {
      costUsd: Number(input.costUsd.toFixed(4)),
      durationMs: input.durationMs,
      claudeCalls: input.claudeCalls,
    },
    reviewerNotes: [],
    extractionNotes: app.extractionNotes,
  };
}

const STATUS_ICON: Record<string, string> = {
  met: "✅ Met",
  "not-met": "❌ Not met",
  "needs-review": "⚠️ Needs review",
};

export function reportToMarkdown(r: Report): string {
  const lines: string[] = [];
  lines.push(`# Pre-Approval Website Verification`);
  lines.push("");
  lines.push(`**${r.outcome.headline}**`);
  lines.push("");
  lines.push(`- **Participant:** ${r.request.participantName ?? "—"}`);
  lines.push(`- **Category:** ${r.categoryLabel}`);
  lines.push(`- **Provider / vendor:** ${r.request.provider ?? "—"}`);
  lines.push(`- **Requested:** ${r.request.requestedItem ?? "—"}`);
  lines.push(`- **Website:** ${r.request.url ?? "—"}`);
  lines.push(`- **Reviewed:** ${new Date(r.generatedAt).toLocaleString("en-US")}`);
  if (r.outcome.flags.length) {
    lines.push("");
    lines.push(`> **Flags:** ${r.outcome.flags.join(" · ")}`);
  }
  lines.push("");
  lines.push(`## Rate comparison`);
  lines.push("");
  lines.push(`| Requested (form) | Found (website) | Verdict |`);
  lines.push(`|---|---|---|`);
  lines.push(
    `| ${r.rate.requested ?? "—"} | ${r.rate.found ?? "—"} | ${r.rate.verdict} |`,
  );
  if (r.rate.note) lines.push(`\n${r.rate.note}`);
  lines.push("");
  lines.push(`## Website findings (what the website can prove)`);
  lines.push("");
  for (const f of r.findings) {
    lines.push(`### ${STATUS_ICON[f.status] ?? f.status} — ${f.label}`);
    lines.push(f.note);
    if (f.quote) lines.push(`\n> "${f.quote}"`);
    if (f.evidenceFile) lines.push(`\nEvidence: \`${f.evidenceFile}\``);
    if (f.evidenceUrl) lines.push(`Source: ${f.evidenceUrl}`);
    lines.push("");
  }
  lines.push(`## Internal items (not verifiable from a website)`);
  lines.push("");
  lines.push(`_${r.internalNote}_`);
  lines.push("");
  lines.push(`These are the applicant's form attestations — the reviewer verifies them:`);
  lines.push("");
  for (const item of r.internalItems) {
    lines.push(`- [${item.applicantAnswer}] ${item.question}`);
  }
  lines.push("");
  lines.push(`## Evidence captures`);
  lines.push("");
  for (const e of r.evidence) {
    lines.push(`- **${e.label}** (${e.kind}) — \`${e.file}\``);
    lines.push(`  - URL: ${e.url}`);
    lines.push(`  - Captured: ${e.capturedAt}`);
    lines.push(`  - SHA-256: \`${e.sha256}\``);
  }
  lines.push("");
  lines.push(`---`);
  lines.push(
    `_Generated by Preflight via the Claude Code CLI · ${r.telemetry.claudeCalls} calls · ` +
      `$${r.telemetry.costUsd} · ${(r.telemetry.durationMs / 1000).toFixed(1)}s. ` +
      `The tool assists the reviewer; a human makes the final approve/deny decision._`,
  );
  return lines.join("\n");
}

export function writeReportPackage(dir: string, report: Report): void {
  writeFileSync(join(dir, "report.json"), JSON.stringify(report, null, 2));
  writeFileSync(join(dir, "report.md"), reportToMarkdown(report));
}
