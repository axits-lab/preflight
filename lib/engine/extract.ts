// Extraction: application PDF -> structured request details.
//
// Robustness over real, imperfect, possibly-scanned forms is a graded axis, so
// this leans on Claude Code's native PDF reading (the Read tool) rather than a
// brittle text parser, and captures the FULL YES/NO checklist so the report can
// separate website-verifiable items from internal ones.

import { z } from "zod";
import { runClaude } from "../claude/cli";
import { listChecklists } from "./checklists";
import type { ExtractedApplication } from "./types";

const ExtractionSchema = z.object({
  category: z.enum([
    "community-class",
    "coaching",
    "membership",
    "hri",
    "otps",
    "transition-program",
    "appeal",
  ]),
  categoryConfidence: z.enum(["high", "medium", "low"]),
  participantName: z.string().nullable(),
  participantAge: z.number().nullable(),
  fiCoordinator: z.string().nullable(),
  broker: z.string().nullable(),
  requestedItem: z.string().nullable(),
  provider: z.string().nullable(),
  url: z.string().nullable(),
  statedFee: z.string().nullable(),
  feeFieldLabel: z.string().nullable(),
  checklistAnswers: z.array(
    z.object({
      question: z.string(),
      answer: z.enum(["yes", "no", "unknown"]),
    }),
  ),
  denialReason: z.string().nullable(),
  extractionNotes: z.array(z.string()),
});

const JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: [
    "category",
    "categoryConfidence",
    "participantName",
    "participantAge",
    "fiCoordinator",
    "broker",
    "requestedItem",
    "provider",
    "url",
    "statedFee",
    "feeFieldLabel",
    "checklistAnswers",
    "denialReason",
    "extractionNotes",
  ],
  properties: {
    category: {
      type: "string",
      enum: [
        "community-class",
        "coaching",
        "membership",
        "hri",
        "otps",
        "transition-program",
        "appeal",
      ],
    },
    categoryConfidence: { type: "string", enum: ["high", "medium", "low"] },
    participantName: { type: ["string", "null"] },
    participantAge: { type: ["number", "null"] },
    fiCoordinator: { type: ["string", "null"] },
    broker: { type: ["string", "null"] },
    requestedItem: { type: ["string", "null"] },
    provider: { type: ["string", "null"] },
    url: { type: ["string", "null"] },
    statedFee: { type: ["string", "null"] },
    feeFieldLabel: { type: ["string", "null"] },
    checklistAnswers: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["question", "answer"],
        properties: {
          question: { type: "string" },
          answer: { type: "string", enum: ["yes", "no", "unknown"] },
        },
      },
    },
    denialReason: { type: ["string", "null"] },
    extractionNotes: { type: "array", items: { type: "string" } },
  },
};

function buildPrompt(pdfPath: string): string {
  const catalog = listChecklists()
    .map((c) => `- ${c.category}: form titled "${c.formTitle}" (${c.label})`)
    .join("\n");

  return `You are the extraction step of a pre-approval verification tool for a NY
Self-Direction (OPWDD) program. Read the application form PDF at:

  ${pdfPath}

Extract the request details exactly as written. Do not infer or invent values —
use null when a field is absent or unreadable, and add an entry to
extractionNotes explaining anything missing or ambiguous.

Category is one of these, chosen from the form's title/content:
${catalog}

Guidance:
- "requestedItem" is the class / item / service / program / membership name.
- "url" is the link to webpage / place of publication / item link on the form.
- "statedFee" is the fee/rate/price verbatim (e.g. "$80 per 30-minute session").
- "feeFieldLabel" is that fee field's label on this form (e.g. "Fee per Session",
  "Membership Fee", "Fee per Course", "Price").
- "checklistAnswers" MUST contain every YES/NO question on the form with the
  box that is actually checked (yes/no), or "unknown" if neither is clear.
- "denialReason" applies only to Appeal forms — the reason the request was denied.
- Set categoryConfidence to "low" if the form type is ambiguous.`;
}

export async function extractApplication(
  pdfPath: string,
  cwd: string,
): Promise<{ application: ExtractedApplication; costUsd: number; durationMs: number }> {
  const result = await runClaude(
    {
      prompt: buildPrompt(pdfPath),
      jsonSchema: JSON_SCHEMA,
      allowedTools: ["Read"],
      cwd,
      timeoutMs: 180_000,
    },
    ExtractionSchema,
  );
  return {
    application: result.data as ExtractedApplication,
    costUsd: result.costUsd,
    durationMs: result.durationMs,
  };
}
