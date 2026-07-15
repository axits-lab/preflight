// Evidence capture via a real headless browser (Playwright).
//
// Produces the two kinds of evidence the audit file requires:
//   1. a whole-page capture of the provider's website, and
//   2. targeted captures, one per confirmed requirement.
// Every image is stamped with a visible capture date/time + the URL, and
// hashed (SHA-256) so an auditor can prove it was not altered.

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import type { EvidenceCapture } from "./types";

export interface OpenResult {
  ok: boolean;
  status: number | null;
  finalUrl: string;
  error: string | null;
}

export class SiteCapture {
  private browser!: Browser;
  private page!: Page;
  private stampPage!: Page;
  private counter = 0;

  constructor(
    /** Absolute directory to write evidence PNGs into. */
    private readonly evidenceDir: string,
    /** Path prefix stored in the report (relative to the package root). */
    private readonly relPrefix = "evidence",
  ) {
    mkdirSync(this.evidenceDir, { recursive: true });
  }

  async start(): Promise<void> {
    this.browser = await chromium.launch({ headless: true });
    const context = await this.browser.newContext({
      viewport: { width: 1366, height: 900 },
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
        "(KHTML, like Gecko) Chrome/149.0 Safari/537.36",
    });
    this.page = await context.newPage();
    this.stampPage = await context.newPage();
  }

  /** Navigate to a URL, tolerating slow/broken provider sites. */
  async open(url: string): Promise<OpenResult> {
    try {
      const resp = await this.page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
      // Give client-rendered pages a moment to paint.
      await this.page.waitForTimeout(2500).catch(() => {});
      return {
        ok: (resp?.status() ?? 0) < 400,
        status: resp?.status() ?? null,
        finalUrl: this.page.url(),
        error: null,
      };
    } catch (err) {
      return {
        ok: false,
        status: null,
        finalUrl: url,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  get currentUrl(): string {
    return this.page.url();
  }

  /** Visible text of the current page, capped for prompt budget. */
  async pageText(maxChars = 18_000): Promise<string> {
    const text = await this.page
      .evaluate(() => document.body?.innerText ?? "")
      .catch(() => "");
    return text.replace(/\n{3,}/g, "\n\n").slice(0, maxChars);
  }

  /** Whole-page screenshot — the "here is the website we reviewed" record. */
  async fullPage(label = "Full page of the provider website"): Promise<EvidenceCapture> {
    const raw = await this.page.screenshot({ fullPage: true }).catch(async () => {
      // Some very tall/animated pages fail fullPage; fall back to viewport.
      return this.page.screenshot();
    });
    return this.persist(raw, "full-page", label);
  }

  /**
   * Targeted capture for one confirmed requirement. Scrolls to the first
   * element containing `quote` and screenshots it; falls back to the viewport.
   */
  async targeted(label: string, quote: string | null): Promise<EvidenceCapture> {
    let raw: Buffer | null = null;
    if (quote && quote.trim().length > 3) {
      const snippet = quote.trim().slice(0, 60);
      try {
        const locator = this.page
          .locator(`text=${JSON.stringify(snippet)}`)
          .first();
        await locator.scrollIntoViewIfNeeded({ timeout: 4000 });
        raw = await locator.screenshot({ timeout: 4000 });
      } catch {
        raw = null;
      }
    }
    if (!raw) raw = await this.page.screenshot(); // viewport fallback
    return this.persist(raw, "targeted", label);
  }

  /** Overlay a date/time + URL banner and write the PNG; returns the record. */
  private async persist(
    raw: Buffer,
    kind: "full-page" | "targeted",
    label: string,
  ): Promise<EvidenceCapture> {
    const capturedAt = new Date().toISOString();
    const url = this.page.url();
    const stamped = await this.stamp(raw, url, label, capturedAt);

    this.counter += 1;
    const name = `${String(this.counter).padStart(2, "0")}-${kind}.png`;
    writeFileSync(join(this.evidenceDir, name), stamped);
    const sha256 = createHash("sha256").update(stamped).digest("hex");

    return {
      kind,
      file: `${this.relPrefix}/${name}`,
      url,
      capturedAt,
      label,
      sha256,
    };
  }

  /** Compose the raw screenshot under an audit banner using a second page. */
  private async stamp(
    raw: Buffer,
    url: string,
    label: string,
    capturedAt: string,
  ): Promise<Buffer> {
    const b64 = raw.toString("base64");
    const pretty = new Date(capturedAt).toLocaleString("en-US", {
      timeZone: "America/New_York",
      dateStyle: "medium",
      timeStyle: "medium",
    });
    const html = `<!doctype html><html><head><meta charset="utf-8"/>
<style>
  * { margin: 0; box-sizing: border-box; }
  body { background: #0b0f14; font-family: -apple-system, Segoe UI, Roboto, sans-serif; }
  #wrap { display: inline-block; }
  #bar { background: #111827; color: #e5e7eb; padding: 10px 16px; font-size: 13px;
         display: flex; gap: 16px; align-items: baseline; border-bottom: 3px solid #f97316; }
  #bar .brand { color: #f97316; font-weight: 700; letter-spacing: .3px; }
  #bar .label { font-weight: 600; }
  #bar .meta { color: #9ca3af; font-variant-numeric: tabular-nums; }
  #bar .url { color: #93c5fd; max-width: 720px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  img { display: block; }
</style></head>
<body><div id="wrap">
  <div id="bar">
    <span class="brand">PREFLIGHT · EVIDENCE</span>
    <span class="label">${escapeHtml(label)}</span>
    <span class="meta">${escapeHtml(pretty)} ET</span>
    <span class="url">${escapeHtml(url)}</span>
  </div>
  <img src="data:image/png;base64,${b64}"/>
</div></body></html>`;

    await this.stampPage.setContent(html, { waitUntil: "load" });
    const wrap = this.stampPage.locator("#wrap");
    return wrap.screenshot();
  }

  async close(): Promise<void> {
    await this.browser?.close().catch(() => {});
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;",
  );
}
