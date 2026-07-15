# Preflight — Pre-Approval Website Verification

Preflight assists a Pre-Approvals reviewer. Given a completed pre-approval
application (a PDF form), it:

1. **Reads the form** and pulls out the request (category, item, provider, the
   website link, and the fee stated).
2. **Visits the provider's website** in a real browser and verifies the
   *publicly-checkable* facts for that category.
3. **Captures date-stamped evidence** — a whole-page screenshot plus a labelled
   screenshot for each confirmed fact, each stamped with the capture time + URL
   and SHA-256 hashed for the audit file.
4. **Produces a review-ready report** — an at-a-glance signal, a rate
   comparison, per-criterion findings with quoted evidence, and a clear line
   between what the website can prove and what stays internal.

**Preflight never approves or denies anything.** A human reviewer always makes
the final decision. Honest "couldn't verify this" results are correct and
expected.

The reasoning runs on **your own Claude Code CLI session** — no API key, no
separate service. That is also the demo: a local web app driven by the CLI you
already have.

---

## What makes this trustworthy (the crux)

The Project Brief calls out §5 — *what a website can and can't prove* — as the
heart of the evaluation. Preflight is built around it:

- **Config-driven checklists.** Each category's website-verifiable criteria live
  in a plain YAML file under [`config/checklists/`](config/checklists). A
  non-engineer can add a category by dropping in a new file — nothing is
  hard-coded in the control flow. See [docs/adding-a-category.md](docs/adding-a-category.md).
- **Internal vs. website, always separated.** The report shows the tool's own
  website findings *and*, separately, the applicant's form attestations marked
  clearly as internal — never guessed.
- **No hallucinated evidence.** Every "met" finding must quote the exact line
  from the captured page. If the page doesn't show a fact, the tool answers
  *needs-review* — it never invents a yes/no.
- **Genuine, tamper-evident captures.** Screenshots come from a real headless
  browser, are stamped with a visible date/time and URL, and are SHA-256 hashed.

---

## Run it (non-technical instructions)

You need [Node.js](https://nodejs.org) 20+ and the
[Claude Code CLI](https://claude.com/claude-code) installed and logged in
(run `claude` once to sign in). Then:

```bash
pnpm install            # one-time: install dependencies
pnpm exec playwright install chromium   # one-time: install the browser
```

### Option A — the web app (recommended for reviewers)

```bash
pnpm dev
```

Open **http://localhost:3000**. You'll see every sample application as a card.

- Click **Run verification** to watch Preflight work live — reading the form,
  opening the site, capturing evidence, ticking off each check.
- Click **Open report** to read the finished report, view the evidence, and
  talk to the **Reviewer assistant** in plain language:
  *"change the fee item to needs review"*, *"add a note that I called the
  provider"*, or just ask a question.

### Option B — the command line (reproducible batch runs)

```bash
pnpm verify --all        # verify every sample form
pnpm verify 07           # verify the sample whose name contains "07"
pnpm verify samples/Sample-01---Community-Class-GallopNYC.pdf
```

Each run streams progress to the terminal and writes a full report package to
`output/<name>/` — `report.md` (human-readable), `report.json`, and an
`evidence/` folder of date-stamped screenshots.

---

## What's in the box

```
config/checklists/     One YAML per category — the website-verifiable criteria.
lib/claude/cli.ts      The Claude CLI proxy (headless, structured output).
lib/engine/            The pipeline: extract → route → capture → verify → report.
  extract.ts             Reads the PDF into a structured request.
  checklists.ts          Loads + validates the YAML checklists.
  capture.ts             Real-browser evidence (Playwright), stamped + hashed.
  verify.ts              Judges each criterion against the captured page text.
  report.ts              Assembles the report; writes report.md + report.json.
  pipeline.ts            Orchestrates and streams progress events.
scripts/verify-cli.ts  The command-line runner.
app/                   The Next.js dashboard, live-run view, and report view.
output/                Generated report packages (committed sample outputs).
samples/               The ten sample application PDFs (synthetic participants).
docs/                  How to add a category; limitations & production notes.
```

---

## The ten samples

All seven form types, with a deliberate spread of difficulty:

| Sample | Category | Note |
|---|---|---|
| 01 GallopNYC | Community Class | clean, published fees + schedule |
| 02 Gracie Barra | Community Class | published, some gated details |
| 03 92NY Parenting | Coaching | fees may be gated |
| 04 Planet Fitness | Membership | gyms often gate pricing → *needs-review* |
| 05 Brooklyn Museum | Membership | published membership tiers |
| 06 Bathroom grab bar | HRI | eligible household item |
| 07 Laptop | HRI | **exclusion-list trap** — computer hardware, flagged |
| 08 Weighted blanket | OTPS | eligible good |
| 09 LaGuardia ACE | Transition Program | noncredit, skill-building |
| 10 Gracie Barra appeal | Appeal | re-runs the class checks vs. the denial reason |

Amazon and some gyms actively block bots / gate prices — Preflight handles that
honestly ("cannot verify / needs review") rather than fabricating a finding.

---

## Documentation

- [docs/adding-a-category.md](docs/adding-a-category.md) — add or change a
  form/checklist (no engineering required).
- [docs/limitations.md](docs/limitations.md) — limitations, assumptions, and
  what production-readiness would require (including PHI handling).

## Data & privacy

Sample participants are synthetic. Preflight only sends the form and captured
public web content to your local Claude CLI session; it commits no real
participant data. See [docs/limitations.md](docs/limitations.md) for how a
production version would run under strict privacy controls.
