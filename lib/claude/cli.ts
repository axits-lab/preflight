// Claude CLI proxy.
//
// The tool's LLM backbone is the user's authenticated Claude Code CLI, driven
// headlessly (`claude -p`). No API key required — the reviewer's own Claude
// subscription does the reasoning, which is exactly what we want to showcase.
//
// Two surfaces:
//   runClaude()        — one-shot, returns validated structured output.
//   streamClaude()     — line-delimited stream-json for the live dashboard.

import { spawn } from "node:child_process";
import type { ZodType } from "zod";

export interface ClaudeRunOptions {
  /** The user prompt (sent via stdin to avoid ARG_MAX limits). */
  prompt: string;
  /** JSON Schema constraining the structured output. */
  jsonSchema?: Record<string, unknown>;
  /** Tools the headless session may use, e.g. ["Read"]. Default: none. */
  allowedTools?: string[];
  /** Extra directories the tools may access (absolute paths). */
  addDirs?: string[];
  /** Model alias; defaults to claude-opus-4-8. */
  model?: string;
  /** Working directory (must contain any files the prompt references). */
  cwd?: string;
  /** Kill the run after this many ms. Default 180s. */
  timeoutMs?: number;
}

export interface ClaudeResult<T = unknown> {
  /** Parsed structured output (validated if a Zod schema was supplied). */
  data: T;
  /** Raw result text. */
  text: string;
  costUsd: number;
  durationMs: number;
  numTurns: number;
  sessionId: string | null;
}

const CLAUDE_BIN = process.env.CLAUDE_BIN || "claude";

function baseArgs(opts: ClaudeRunOptions, format: "json" | "stream-json") {
  const args = ["-p", "--output-format", format, "--model", opts.model || "claude-opus-4-8"];
  if (format === "stream-json") args.push("--verbose"); // stream-json requires verbose
  if (opts.jsonSchema) args.push("--json-schema", JSON.stringify(opts.jsonSchema));
  if (opts.allowedTools?.length) args.push("--allowed-tools", ...opts.allowedTools);
  for (const dir of opts.addDirs || []) args.push("--add-dir", dir);
  return args;
}

/** Run Claude headlessly and return validated structured output. */
export async function runClaude<T = unknown>(
  opts: ClaudeRunOptions,
  schema?: ZodType<T>,
): Promise<ClaudeResult<T>> {
  const args = baseArgs(opts, "json");
  const { stdout } = await spawnClaude(args, opts.prompt, opts.cwd, opts.timeoutMs);

  let envelope: Record<string, unknown>;
  try {
    envelope = JSON.parse(stdout);
  } catch {
    throw new Error(`Claude CLI returned non-JSON output: ${stdout.slice(0, 500)}`);
  }
  if (envelope.is_error) {
    throw new Error(`Claude CLI error: ${envelope.result ?? envelope.api_error_status}`);
  }

  const structured = envelope.structured_output ?? safeParse(envelope.result);
  const data = schema ? schema.parse(structured) : (structured as T);

  return {
    data,
    text: typeof envelope.result === "string" ? envelope.result : JSON.stringify(structured),
    costUsd: Number(envelope.total_cost_usd) || 0,
    durationMs: Number(envelope.duration_ms) || 0,
    numTurns: Number(envelope.num_turns) || 0,
    sessionId: (envelope.session_id as string) || null,
  };
}

/**
 * Stream Claude's activity as parsed stream-json events. Yields each event so
 * the dashboard can show the CLI "thinking" live. The final `result` event
 * carries structured output and cost.
 */
export async function* streamClaude(
  opts: ClaudeRunOptions,
): AsyncGenerator<Record<string, unknown>> {
  const args = baseArgs(opts, "stream-json");
  const child = spawn(CLAUDE_BIN, args, {
    cwd: opts.cwd,
    stdio: ["pipe", "pipe", "pipe"],
  });
  child.stdin.write(opts.prompt);
  child.stdin.end();

  let buffer = "";
  for await (const chunk of child.stdout) {
    buffer += chunk.toString();
    let nl: number;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      try {
        yield JSON.parse(line);
      } catch {
        // ignore partial / non-json lines
      }
    }
  }
  await new Promise<void>((resolve) => child.on("close", () => resolve()));
}

function spawnClaude(
  args: string[],
  prompt: string,
  cwd?: string,
  timeoutMs = 180_000,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(CLAUDE_BIN, args, { cwd, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`Claude CLI timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0 && !stdout) {
        reject(new Error(`Claude CLI exited ${code}: ${stderr.slice(0, 500)}`));
      } else {
        resolve({ stdout, stderr });
      }
    });

    child.stdin.write(prompt);
    child.stdin.end();
  });
}

function safeParse(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}
