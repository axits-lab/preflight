// Server-only helpers for reading generated report packages off disk.
// The dashboard reads these directly in server components; no database needed.

import "server-only";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { slugForPdf } from "./engine/pipeline";
import type { Report } from "./engine/types";

const ROOT = process.cwd();
const OUTPUT = join(ROOT, "output");
const SAMPLES = join(ROOT, "samples");

export interface QueueItem {
  id: string;
  sampleFile: string;
  /** Human label derived from the filename. */
  title: string;
  hasReport: boolean;
  report: Report | null;
}

function prettyTitle(file: string): string {
  return file
    .replace(/\.pdf$/i, "")
    .replace(/^Sample-\d+---/i, "")
    .replace(/---/g, " — ")
    .replace(/-/g, " ");
}

export function loadReport(id: string): Report | null {
  const path = join(OUTPUT, id, "report.json");
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Report;
  } catch {
    return null;
  }
}

export function saveReport(report: Report): void {
  const path = join(OUTPUT, report.id, "report.json");
  writeFileSync(path, JSON.stringify(report, null, 2));
}

/** The full queue: every sample form, joined with its report if one exists. */
export function loadQueue(): QueueItem[] {
  const samples = existsSync(SAMPLES)
    ? readdirSync(SAMPLES)
        .filter((f) => f.toLowerCase().endsWith(".pdf"))
        .sort()
    : [];
  return samples.map((file) => {
    const id = slugForPdf(file);
    const report = loadReport(id);
    return {
      id,
      sampleFile: file,
      title: prettyTitle(file),
      hasReport: report !== null,
      report,
    };
  });
}

export function listReports(): Report[] {
  if (!existsSync(OUTPUT)) return [];
  return readdirSync(OUTPUT)
    .map((id) => loadReport(id))
    .filter((r): r is Report => r !== null)
    .sort((a, b) => (a.generatedAt < b.generatedAt ? 1 : -1));
}
