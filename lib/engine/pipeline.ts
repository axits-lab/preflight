// The verification pipeline: form PDF -> extract -> route -> capture -> verify
// -> evidence -> report. Implemented as an async generator so both the CLI
// runner and the web dashboard can stream progress as it happens, while still
// getting the final Report as the generator's return value.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { SiteCapture } from "./capture";
import { getChecklist } from "./checklists";
import { extractApplication } from "./extract";
import { assembleReport, writeReportPackage } from "./report";
import { verifyCriteria } from "./verify";
import type { EvidenceCapture, ProgressEvent, Report } from "./types";

export interface RunOptions {
  /** Absolute path to the application PDF. */
  pdfPath: string;
  /** Project root (cwd for the Claude CLI + base for output). */
  cwd: string;
  /** Output root; defaults to <cwd>/output. */
  outputRoot?: string;
}

export function slugForPdf(pdfPath: string): string {
  return basename(pdfPath)
    .replace(/\.pdf$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function* runPipeline(
  opts: RunOptions,
): AsyncGenerator<ProgressEvent, Report, void> {
  const startedAt = Date.now();
  const id = slugForPdf(opts.pdfPath);
  const outputRoot = opts.outputRoot ?? join(opts.cwd, "output");
  const packageDir = join(outputRoot, id);
  const evidenceDir = join(packageDir, "evidence");
  mkdirSync(evidenceDir, { recursive: true });

  const fileBytes = readFileSync(opts.pdfPath);
  const fileSha256 = createHash("sha256").update(fileBytes).digest("hex");

  let costUsd = 0;
  let claudeCalls = 0;

  // 1. Read the application form.
  yield { type: "phase", phase: "Reading application form", detail: basename(opts.pdfPath) };
  const { application, costUsd: exCost, durationMs: exMs } = await extractApplication(
    opts.pdfPath,
    opts.cwd,
  );
  costUsd += exCost;
  claudeCalls += 1;
  yield { type: "claude", label: "extract", costUsd: exCost, durationMs: exMs };
  yield { type: "extracted", application };

  const config = getChecklist(application.category);
  yield {
    type: "log",
    message: `Category: ${config.label} (${application.categoryConfidence} confidence). ` +
      `${config.criteria.length} website-verifiable checks.`,
  };

  // 2. Open the provider website and capture evidence.
  const capture = new SiteCapture(evidenceDir);
  const evidence: EvidenceCapture[] = [];
  let pageText = "";
  let openError: string | null = null;
  let siteReachable = false;

  if (!application.url) {
    openError = "No URL was found on the form.";
    yield { type: "log", message: openError };
  } else {
    yield { type: "phase", phase: "Opening provider website" };
    yield { type: "navigating", url: application.url };
    await capture.start();
    const opened = await capture.open(application.url);
    siteReachable = opened.ok;
    if (!opened.ok) {
      openError = opened.error ?? `Site returned status ${opened.status}`;
      yield { type: "error", message: `Could not load site: ${openError}` };
    } else {
      const full = await capture.fullPage(
        `Provider website — ${application.provider ?? application.url}`,
      );
      evidence.push(full);
      yield { type: "captured", capture: full };
      pageText = await capture.pageText();
      yield {
        type: "log",
        message: `Captured whole-page evidence and read ${pageText.length} chars of page text.`,
      };
    }
  }

  // 3. Verify the website-verifiable criteria against the captured page.
  yield { type: "phase", phase: "Verifying website-checkable facts" };
  const { findings, rate, costUsd: vCost, durationMs: vMs } = await verifyCriteria(
    application,
    config,
    pageText,
    openError,
  );
  costUsd += vCost;
  claudeCalls += 1;
  yield { type: "claude", label: "verify", costUsd: vCost, durationMs: vMs };

  // 4. Targeted evidence capture, one per confirmed (met) criterion.
  if (siteReachable) {
    yield { type: "phase", phase: "Capturing targeted evidence" };
    for (const f of findings) {
      if (f.status === "met") {
        const config2 = config.criteria.find((c) => c.id === f.id);
        const shot = await capture.targeted(
          config2?.evidenceLabel ?? f.label,
          f.quote,
        );
        evidence.push(shot);
        f.evidenceFile = shot.file;
        yield { type: "captured", capture: shot };
      }
      yield { type: "criterion", finding: f };
    }
  } else {
    for (const f of findings) yield { type: "criterion", finding: f };
  }

  await capture.close();

  // 5. Assemble + write the report package.
  yield { type: "phase", phase: "Writing report package" };
  const report = assembleReport({
    id,
    sourceFile: basename(opts.pdfPath),
    fileSha256,
    app: application,
    config,
    findings,
    rate,
    evidence,
    siteReachable,
    costUsd,
    durationMs: Date.now() - startedAt,
    claudeCalls,
  });
  writeReportPackage(packageDir, report);

  yield { type: "done", report };
  return report;
}
