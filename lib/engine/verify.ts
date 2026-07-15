// Verification: judge each website-verifiable criterion against the ACTUAL
// captured page text. This is where evidence integrity is enforced — the model
// is instructed to quote the exact supporting line and to answer "needs-review"
// (never a guessed yes/no) whenever the page does not show the fact.

import { z } from "zod";
import { runClaude } from "../claude/cli";
import type {
  ChecklistConfig,
  CriterionFinding,
  ExtractedApplication,
  RateComparison,
} from "./types";

const VerifySchema = z.object({
  rate: z.object({
    found: z.string().nullable(),
    verdict: z.enum(["matches", "differs", "not-published", "not-applicable"]),
    note: z.string(),
  }),
  findings: z.array(
    z.object({
      id: z.string(),
      status: z.enum(["met", "not-met", "needs-review"]),
      note: z.string(),
      quote: z.string().nullable(),
    }),
  ),
});

type VerifyOut = z.infer<typeof VerifySchema>;

function jsonSchema(criterionIds: string[]): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["rate", "findings"],
    properties: {
      rate: {
        type: "object",
        additionalProperties: false,
        required: ["found", "verdict", "note"],
        properties: {
          found: { type: ["string", "null"] },
          verdict: {
            type: "string",
            enum: ["matches", "differs", "not-published", "not-applicable"],
          },
          note: { type: "string" },
        },
      },
      findings: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["id", "status", "note", "quote"],
          properties: {
            id: { type: "string", enum: criterionIds },
            status: { type: "string", enum: ["met", "not-met", "needs-review"] },
            note: { type: "string" },
            quote: { type: ["string", "null"] },
          },
        },
      },
    },
  };
}

function buildPrompt(
  app: ExtractedApplication,
  config: ChecklistConfig,
  pageText: string,
  openError: string | null,
): string {
  const criteria = config.criteria
    .map(
      (c) =>
        `- id: ${c.id}\n  requirement: ${c.question}\n  where to look: ${c.howToCheck}`,
    )
    .join("\n");

  const caps = config.feeCheck?.caps.map((c) => `  - ${c}`).join("\n") ?? "  - none";

  const appealFrame =
    app.category === "appeal" && app.denialReason
      ? `\nThis is an APPEAL. The request was denied for: "${app.denialReason}".
For each criterion, weigh whether the website evidence supports or refutes that
specific reason, and say so in the note.\n`
      : "";

  const pageBlock = openError
    ? `The provider website could NOT be loaded (error: ${openError}). No page
text is available. Every criterion that depends on the page must be
"needs-review" with a note that the site was unreachable.`
    : `PAGE TEXT (verbatim, from ${app.url}):\n"""\n${pageText}\n"""`;

  return `You are the verification step of a pre-approval website-checking tool.
A human reviewer makes the final approve/deny decision — you only gather and
weigh publicly-checkable evidence. Honest "needs-review" is a correct result.

Request:
  category: ${config.label}
  requested item: ${app.requestedItem ?? "(unknown)"}
  provider: ${app.provider ?? "(unknown)"}
  stated fee on form: ${app.statedFee ?? "(none)"} (${app.feeFieldLabel ?? "fee"})
${appealFrame}
Website-verifiable criteria to judge:
${criteria}

Fee / cap context:
${caps}

${pageBlock}

RULES — follow exactly:
1. Judge every criterion ONLY from the page text above. Do not use outside
   knowledge about the provider.
2. "met" requires a specific supporting line — put that exact line in "quote".
3. If the page does not show the fact, use "needs-review" and set quote to null.
   Do NOT guess yes/no.
4. Use "not-met" only when the page shows the requirement is contradicted
   (e.g. the item is clearly on an exclusion list, or pricing is segregated).
5. For the rate: compare the form's stated fee to any price on the page.
   "matches" only if the amount and period line up; "not-published" if no price
   is visible; "not-applicable" if the category has no fee to match.
6. Return one finding per criterion id, and nothing else.`;
}

export async function verifyCriteria(
  app: ExtractedApplication,
  config: ChecklistConfig,
  pageText: string,
  openError: string | null,
): Promise<{
  findings: CriterionFinding[];
  rate: RateComparison;
  costUsd: number;
  durationMs: number;
}> {
  const ids = config.criteria.map((c) => c.id);
  const result = await runClaude(
    {
      prompt: buildPrompt(app, config, pageText, openError),
      jsonSchema: jsonSchema(ids),
      timeoutMs: 180_000,
    },
    VerifySchema,
  );

  const out = result.data as VerifyOut;
  const byId = new Map(out.findings.map((f) => [f.id, f]));

  const findings: CriterionFinding[] = config.criteria.map((c) => {
    const f = byId.get(c.id);
    return {
      id: c.id,
      label: c.label,
      status: f?.status ?? "needs-review",
      note: f?.note ?? "No verdict returned; left for reviewer.",
      quote: f?.quote ?? null,
      evidenceUrl: app.url,
      evidenceFile: null, // filled after targeted capture
      critical: c.critical,
    };
  });

  const rate: RateComparison = {
    requested: app.statedFee,
    found: out.rate.found,
    verdict: out.rate.verdict,
    note: out.rate.note,
  };

  return { findings, rate, costUsd: result.costUsd, durationMs: result.durationMs };
}
