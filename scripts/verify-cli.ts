#!/usr/bin/env tsx
// Preflight CLI — reproducible, non-technical-friendly batch runner.
//
//   pnpm verify <file.pdf>     verify one application
//   pnpm verify --all          verify every PDF in ./samples
//   pnpm verify 07             verify the sample whose name contains "07"
//
// Each run streams progress to the terminal and writes a full report package
// (report.md + report.json + date-stamped evidence) under ./output/<slug>/.

import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { runPipeline, slugForPdf } from "../lib/engine/pipeline";
import type { ProgressEvent, Report } from "../lib/engine/types";

const CWD = process.cwd();
const SAMPLES = join(CWD, "samples");

const c = {
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
  orange: (s: string) => `\x1b[38;5;208m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  blue: (s: string) => `\x1b[36m${s}\x1b[0m`,
};

function resolveTargets(args: string[]): string[] {
  if (args.includes("--all") || args.length === 0) {
    return readdirSync(SAMPLES)
      .filter((f) => f.toLowerCase().endsWith(".pdf"))
      .sort()
      .map((f) => join(SAMPLES, f));
  }
  const targets: string[] = [];
  for (const arg of args) {
    if (arg.startsWith("--")) continue;
    if (existsSync(arg)) {
      targets.push(resolve(arg));
      continue;
    }
    const match = readdirSync(SAMPLES).find((f) =>
      f.toLowerCase().includes(arg.toLowerCase()),
    );
    if (match) targets.push(join(SAMPLES, match));
    else console.error(c.red(`No sample matches "${arg}"`));
  }
  return targets;
}

function renderEvent(ev: ProgressEvent): void {
  switch (ev.type) {
    case "phase":
      console.log(`\n${c.orange("▸")} ${c.bold(ev.phase)}${ev.detail ? c.dim(` · ${ev.detail}`) : ""}`);
      break;
    case "extracted": {
      const a = ev.application;
      console.log(
        c.dim(`  → ${a.category} · ${a.provider ?? "?"} · ${a.requestedItem ?? "?"} · ${a.statedFee ?? "no fee"}`),
      );
      break;
    }
    case "navigating":
      console.log(c.dim(`  → ${ev.url}`));
      break;
    case "captured":
      console.log(c.blue(`  📸 ${ev.capture.kind}: ${ev.capture.file}`) + c.dim(` (sha ${ev.capture.sha256.slice(0, 10)}…)`));
      break;
    case "criterion": {
      const f = ev.finding;
      const icon = f.status === "met" ? c.green("✔") : f.status === "not-met" ? c.red("✘") : c.yellow("⚠");
      const crit = f.critical && f.status === "not-met" ? c.red(" [CRITICAL]") : "";
      console.log(`  ${icon} ${f.label}${crit}`);
      break;
    }
    case "claude":
      console.log(c.dim(`  · claude:${ev.label} — $${ev.costUsd.toFixed(4)} / ${(ev.durationMs / 1000).toFixed(1)}s`));
      break;
    case "log":
      console.log(c.dim(`  ${ev.message}`));
      break;
    case "error":
      console.log(c.red(`  ${ev.message}`));
      break;
  }
}

function renderSummary(report: Report): void {
  const sig = report.outcome.signal;
  const badge =
    sig === "clear" ? c.green("● CLEAR") : sig === "attention" ? c.yellow("● ATTENTION") : c.red("● CANNOT VERIFY");
  console.log(`\n  ${badge}  ${report.outcome.headline}`);
  if (report.outcome.flags.length) console.log(c.red(`  flags: ${report.outcome.flags.join(" · ")}`));
  console.log(
    c.dim(`  package: output/${report.id}/  ·  $${report.telemetry.costUsd}  ·  ${(report.telemetry.durationMs / 1000).toFixed(1)}s`),
  );
}

async function main(): Promise<void> {
  const targets = resolveTargets(process.argv.slice(2));
  if (!targets.length) {
    console.error("No targets. Usage: pnpm verify <file.pdf> | --all | <substring>");
    process.exit(1);
  }

  console.log(c.orange(c.bold("\n  PREFLIGHT")) + c.dim("  pre-approval website verification\n") + c.dim(`  ${targets.length} application(s)`));

  const reports: Report[] = [];
  for (const pdf of targets) {
    console.log(c.bold(`\n${"─".repeat(64)}\n  ${slugForPdf(pdf)}`));
    try {
      const gen = runPipeline({ pdfPath: pdf, cwd: CWD });
      let result = await gen.next();
      while (!result.done) {
        renderEvent(result.value);
        result = await gen.next();
      }
      reports.push(result.value);
      renderSummary(result.value);
    } catch (err) {
      console.error(c.red(`  FAILED: ${err instanceof Error ? err.message : String(err)}`));
    }
  }

  const total = reports.reduce((s, r) => s + r.telemetry.costUsd, 0);
  console.log(c.bold(`\n${"─".repeat(64)}`));
  console.log(`  Done. ${reports.length} report(s) · total $${total.toFixed(4)}`);
  for (const r of reports) {
    const dot = r.outcome.signal === "clear" ? c.green("●") : r.outcome.signal === "attention" ? c.yellow("●") : c.red("●");
    console.log(`  ${dot} ${r.id}`);
  }
  console.log("");
}

main();
