// Shared domain types for the Preflight pre-approval verification engine.
//
// The vocabulary here mirrors the Project Brief: a reviewer receives an
// `Application`, the tool checks the `website-verifiable` subset of a
// category `Checklist`, captures `Evidence`, and produces a `Report`.

/** The seven pre-approval categories the tool supports. */
export type CategoryId =
  | "community-class"
  | "coaching"
  | "membership"
  | "hri"
  | "otps"
  | "transition-program"
  | "appeal";

/** Status of a single website-verifiable criterion after research. */
export type CriterionStatus = "met" | "not-met" | "needs-review";

/** How the requested rate compares to what the website publishes. */
export type RateVerdict =
  | "matches"
  | "differs"
  | "not-published"
  | "not-applicable";

// --- Checklist configuration (loaded from config/checklists/*.yaml) ---------

/** One website-verifiable criterion within a category checklist. */
export interface CriterionConfig {
  /** Stable slug, e.g. "open-to-public". */
  id: string;
  /** Short human label for the report row. */
  label: string;
  /** The precise thing to verify, phrased as a question for the model. */
  question: string;
  /** Evidence-capture label, e.g. "Evidence: published fees". */
  evidenceLabel: string;
  /** Guidance the researcher uses to know where to look on a site. */
  howToCheck: string;
  /**
   * If true, a "not-met" here is a hard blocker worth surfacing loudly
   * (e.g. an item on an exclusion list). Purely presentational weight —
   * the tool still never approves/denies.
   */
  critical?: boolean;
}

/** Fee / cap sanity-check configuration for a category. */
export interface FeeCheckConfig {
  /** Which extracted form field carries the requested rate. */
  formField: string;
  /** Program caps, expressed in plain language for the report + model. */
  caps: string[];
}

/** A full category checklist definition. */
export interface ChecklistConfig {
  category: CategoryId;
  label: string;
  /** Title as printed on the paper form, used to sanity-check routing. */
  formTitle: string;
  /** One-line description of the category for the reviewer. */
  summary: string;
  /** The website-verifiable criteria — the tool's actual job. */
  criteria: CriterionConfig[];
  feeCheck?: FeeCheckConfig;
  /** Plain-language note on what stays internal for this category. */
  internalNote: string;
  /** For the appeal category: reuse another category's criteria. */
  reuseCriteriaFrom?: CategoryId;
}

// --- Extraction (form PDF -> structured request) ---------------------------

/** One YES/NO checklist answer as it appears on the filled form. */
export interface FormChecklistAnswer {
  question: string;
  answer: "yes" | "no" | "unknown";
}

/** Structured request details extracted from an application PDF. */
export interface ExtractedApplication {
  category: CategoryId;
  categoryConfidence: "high" | "medium" | "low";
  participantName: string | null;
  participantAge: number | null;
  fiCoordinator: string | null;
  broker: string | null;
  /** The requested class / item / membership / program name. */
  requestedItem: string | null;
  provider: string | null;
  /** The URL the tool must research. */
  url: string | null;
  /** The fee/rate as stated on the form, verbatim. */
  statedFee: string | null;
  /** Label of the fee field on this form, e.g. "Fee per Session". */
  feeFieldLabel: string | null;
  /** Full YES/NO checklist as filled in, for the internal-vs-web split. */
  checklistAnswers: FormChecklistAnswer[];
  /** Appeal only: the stated denial reason to re-examine against. */
  denialReason: string | null;
  /** Anything the extractor flagged as missing/ambiguous. */
  extractionNotes: string[];
}

// --- Evidence & findings ----------------------------------------------------

/** A single captured piece of evidence for the audit file. */
export interface EvidenceCapture {
  /** "full-page" | "targeted" — the two kinds the brief requires. */
  kind: "full-page" | "targeted";
  /** Relative path to the screenshot within the report package. */
  file: string;
  /** The exact URL captured. */
  url: string;
  /** Visible, human-readable capture timestamp (ISO). */
  capturedAt: string;
  /** For targeted captures: which criterion / requirement it supports. */
  label: string;
  /** SHA-256 of the image bytes, for tamper-evidence. */
  sha256: string;
}

/** The verified result for one website-verifiable criterion. */
export interface CriterionFinding {
  id: string;
  label: string;
  status: CriterionStatus;
  /** Plain-language note; ideally quotes the relevant page line. */
  note: string;
  /** The exact line quoted from the page, if any. */
  quote: string | null;
  /** URL where the evidence was found. */
  evidenceUrl: string | null;
  /** Reference to the targeted evidence capture (file path). */
  evidenceFile: string | null;
  critical?: boolean;
}

/** Rate comparison block for the report. */
export interface RateComparison {
  requested: string | null;
  found: string | null;
  verdict: RateVerdict;
  note: string;
}

/** An internal checklist item — not verifiable from a website. */
export interface InternalItem {
  question: string;
  applicantAnswer: "yes" | "no" | "unknown";
}

// --- Report -----------------------------------------------------------------

export interface Report {
  id: string;
  generatedAt: string;
  source: {
    file: string;
    fileSha256: string;
  };
  category: CategoryId;
  categoryLabel: string;
  request: {
    participantName: string | null;
    provider: string | null;
    requestedItem: string | null;
    url: string | null;
  };
  rate: RateComparison;
  findings: CriterionFinding[];
  internalItems: InternalItem[];
  internalNote: string;
  evidence: EvidenceCapture[];
  /** Overall machine-readable outcome for the reviewer's triage. */
  outcome: {
    /** "clear" | "attention" | "cannot-verify" */
    signal: "clear" | "attention" | "cannot-verify";
    headline: string;
    /** Reviewer-facing flags, e.g. exclusion-list hits. */
    flags: string[];
  };
  /** Cost/telemetry from the Claude CLI runs, for transparency. */
  telemetry: {
    costUsd: number;
    durationMs: number;
    claudeCalls: number;
  };
  /** Reviewer-added notes and manual status overrides. */
  reviewerNotes: string[];
  extractionNotes: string[];
}

// --- Pipeline progress events (for the live dashboard) ----------------------

export type ProgressEvent =
  | { type: "phase"; phase: string; detail?: string }
  | { type: "extracted"; application: ExtractedApplication }
  | { type: "navigating"; url: string }
  | { type: "captured"; capture: EvidenceCapture }
  | { type: "criterion"; finding: CriterionFinding }
  | { type: "claude"; label: string; costUsd: number; durationMs: number }
  | { type: "log"; message: string }
  | { type: "error"; message: string }
  | { type: "done"; report: Report };
