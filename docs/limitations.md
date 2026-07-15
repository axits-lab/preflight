# Limitations, assumptions & production-readiness

## Assumptions

- The reviewer has the **Claude Code CLI** installed and logged in. All model
  reasoning goes through it (`claude -p --output-format json`), so there is no
  API key to manage and the cost lands on the reviewer's own subscription. This
  was a deliberate choice for the take-home: it demonstrates the workflow on a
  local web app with zero credential setup.
- A real application is one of the seven known form types, exported/scanned to
  PDF. The extractor reads the PDF with Claude Code's native PDF reading.
- The **URL on the form is the source of truth** for what to research.

## Known limitations

- **Provider sites vary wildly.** Some publish everything; some gate pricing
  behind a location picker or sign-up flow; some (Amazon, certain gyms) actively
  block automated browsers. Preflight handles this honestly — it returns
  *needs-review* / *cannot-verify* rather than fabricating a finding — but that
  means the "clean" happy path is not always reachable, by design.
- **One landing page per run.** Preflight captures and reads the page the form
  links to (following client-side rendering). It does not currently crawl deeper
  into a site to hunt for a fees page on a different URL. Adding a small
  "find the fees/schedule page" navigation step is the most valuable next
  extension.
- **Targeted screenshots depend on a text match.** A targeted evidence capture
  locates the quoted line on the page; if the quote is an image or is styled
  unusually, Preflight falls back to a viewport screenshot.
- **Exclusion classification uses the item name.** For exclusion-list checks
  (e.g. a laptop = computer hardware), the classification legitimately rests on
  the requested item from the form, not on page text — the report says so
  explicitly so the reviewer can see the basis.
- **Cost & latency.** Each application is two Claude calls (extract + verify),
  roughly $0.4–0.9 and 40–120s depending on the site. The reviewer chat is one
  more call per message.

## What production-readiness would require

- **PHI handling.** Real applications contain participant names, ages, and other
  PHI. A production version would: redact PHI before it leaves the reviewer's
  environment (only the provider URL, item, and fee are actually needed for the
  website check); run the model under a zero-retention / BAA-covered
  configuration; and never commit or log real participant data. Preflight is
  built so the website-check step needs only non-PHI fields — a redaction pass
  in `extract.ts` would drop the rest before any model call that touches the web.
- **Deeper, resilient research.** A production tool would navigate to the fees /
  schedule page, retry with a real browser profile for bot-protected sites, and
  respect robots/rate limits.
- **Durable storage & audit trail.** Reports and evidence would live in an
  audit-grade store (immutable, access-controlled) rather than the local
  `output/` folder, with the SHA-256 hashes anchored so tampering is provable.
- **Human-in-the-loop guarantees.** The tool already never approves/denies. In
  production the approve/deny action would live in the existing internal system
  (Enterprise Manager / eVero), with Preflight attaching evidence to the case.
- **Reviewer accounts, queueing, and SLAs** for a real caseload, plus
  observability on cost and accuracy.

## Explicitly out of scope (per the brief)

Integrating with internal systems, the participant's budget, or the Life Plan;
making the actual approval decision; and handling payment/invoicing.
