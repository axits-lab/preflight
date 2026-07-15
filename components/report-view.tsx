"use client";

import { useState } from "react";
import Link from "next/link";
import { SignalPill, StatusChip } from "@/components/signal";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputTextarea,
  PromptInputFooter,
  PromptInputSubmit,
  type PromptInputMessage,
} from "@/components/ai-elements/prompt-input";
import type { Report } from "@/lib/engine/types";

const RATE_TONE: Record<string, string> = {
  matches: "text-ok",
  differs: "text-warn",
  "not-published": "text-muted-foreground",
  "not-applicable": "text-muted-foreground",
};

interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export function ReportView({ report: initial }: { report: Report }) {
  const [report, setReport] = useState(report0(initial));
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);

  async function send(msg: PromptInputMessage) {
    const text = msg.text?.trim();
    if (!text || busy) return;
    setTurns((t) => [...t, { role: "user", text }]);
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: report.id, message: text }),
      });
      const data = await res.json();
      if (data.error) {
        setTurns((t) => [...t, { role: "assistant", text: `⚠️ ${data.error}` }]);
      } else {
        setTurns((t) => [...t, { role: "assistant", text: data.reply }]);
        if (data.report) setReport(data.report);
      }
    } catch (e) {
      setTurns((t) => [...t, { role: "assistant", text: `⚠️ ${String(e)}` }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-8">
      <div className="mb-5">
        <Link href="/" className="text-xs text-muted-foreground hover:text-foreground">
          ← Queue
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
        {/* Report body */}
        <div className="space-y-5">
          {/* Outcome banner */}
          <section className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  {report.categoryLabel}
                </p>
                <h1 className="mt-1 text-xl font-bold leading-snug">{report.request.requestedItem ?? "—"}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{report.outcome.headline}</p>
              </div>
              <SignalPill signal={report.outcome.signal} className="shrink-0" />
            </div>
            {report.outcome.flags.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {report.outcome.flags.map((f, i) => (
                  <span key={i} className="rounded-md bg-danger/12 px-2 py-1 text-xs text-danger">
                    ⚑ {f}
                  </span>
                ))}
              </div>
            )}
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
              <Field label="Participant" value={report.request.participantName} />
              <Field label="Provider" value={report.request.provider} />
              <Field label="Reviewed" value={new Date(report.generatedAt).toLocaleString("en-US")} />
              <Field
                label="Website"
                value={report.request.url}
                href={report.request.url ?? undefined}
              />
            </dl>
          </section>

          {/* Rate comparison */}
          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Rate comparison
            </h2>
            <div className="flex flex-wrap items-center gap-4">
              <RateBox label="Requested (form)" value={report.rate.requested} />
              <span className="text-muted-foreground">vs</span>
              <RateBox label="Found (website)" value={report.rate.found} />
              <span className={`ml-auto text-sm font-semibold ${RATE_TONE[report.rate.verdict]}`}>
                {report.rate.verdict.replace("-", " ")}
              </span>
            </div>
            {report.rate.note && <p className="mt-3 text-xs text-muted-foreground">{report.rate.note}</p>}
          </section>

          {/* Website findings */}
          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="mb-1 text-sm font-semibold">Website findings</h2>
            <p className="mb-4 text-xs text-muted-foreground">
              What the provider website can actually prove — each backed by a captured, date-stamped screenshot.
            </p>
            <div className="space-y-3">
              {report.findings.map((f) => (
                <div
                  key={f.id}
                  className={`rounded-lg border p-3 ${
                    f.critical && f.status === "not-met" ? "border-danger/40 bg-danger/5" : "border-border bg-secondary/30"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium">{f.label}</span>
                    <StatusChip status={f.status} />
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">{f.note}</p>
                  {f.quote && (
                    <blockquote className="mt-2 border-l-2 border-brand/50 pl-3 text-xs italic text-foreground/80">
                      “{f.quote}”
                    </blockquote>
                  )}
                  {f.evidenceFile && (
                    <button onClick={() => setLightbox(`/api/evidence/${report.id}/${f.evidenceFile}`)} className="mt-2 block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/evidence/${report.id}/${f.evidenceFile}`}
                        alt={f.label}
                        className="max-h-40 rounded-md border border-border object-cover object-top transition hover:brightness-110"
                      />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Internal split */}
          <section className="rounded-xl border border-dashed border-border bg-card/50 p-5">
            <h2 className="mb-1 text-sm font-semibold">Internal items — not verifiable from a website</h2>
            <p className="mb-3 text-xs text-muted-foreground">{report.internalNote}</p>
            <p className="mb-2 text-[11px] uppercase tracking-wide text-muted-foreground">
              Applicant&apos;s form attestations (the reviewer verifies these):
            </p>
            <ul className="space-y-1 text-xs">
              {report.internalItems.map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span
                    className={`mt-0.5 inline-flex w-8 shrink-0 justify-center rounded px-1 py-0.5 text-[10px] font-semibold uppercase ${
                      item.applicantAnswer === "yes" ? "bg-ok/12 text-ok" : item.applicantAnswer === "no" ? "bg-secondary text-muted-foreground" : "bg-warn/12 text-warn"
                    }`}
                  >
                    {item.applicantAnswer}
                  </span>
                  <span className="text-muted-foreground">{item.question}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Evidence gallery */}
          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="mb-3 text-sm font-semibold">Evidence package</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {report.evidence.map((e, i) => (
                <button key={i} onClick={() => setLightbox(`/api/evidence/${report.id}/${e.file}`)} className="group text-left">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/evidence/${report.id}/${e.file}`}
                    alt={e.label}
                    className="aspect-video w-full rounded-md border border-border object-cover object-top transition group-hover:border-brand/50"
                  />
                  <p className="mt-1 truncate text-[11px] text-muted-foreground">{e.label}</p>
                  <p className="truncate text-[10px] text-muted-foreground/60">sha {e.sha256.slice(0, 12)}…</p>
                </button>
              ))}
            </div>
          </section>

          {report.reviewerNotes.length > 0 && (
            <section className="rounded-xl border border-border bg-card p-5">
              <h2 className="mb-2 text-sm font-semibold">Reviewer notes</h2>
              <ul className="space-y-1 text-xs text-muted-foreground">
                {report.reviewerNotes.map((n, i) => (
                  <li key={i}>• {n}</li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Reviewer chat */}
        <aside className="lg:sticky lg:top-6 lg:h-[calc(100vh-3rem)]">
          <div className="flex h-full flex-col rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold">Reviewer assistant</h2>
              <p className="text-[11px] text-muted-foreground">
                Plain language: “change the fee item to needs review”, “add a note”, or ask a question.
              </p>
            </div>
            <Conversation className="flex-1">
              <ConversationContent>
                {turns.length === 0 ? (
                  <ConversationEmptyState
                    title="Ask or adjust"
                    description="The assistant never approves or denies — it only helps you work the report."
                  />
                ) : (
                  turns.map((t, i) => (
                    <Message from={t.role} key={i}>
                      <MessageContent>
                        {t.role === "assistant" ? <MessageResponse>{t.text}</MessageResponse> : t.text}
                      </MessageContent>
                    </Message>
                  ))
                )}
                {busy && <p className="px-2 text-xs text-muted-foreground">thinking…</p>}
              </ConversationContent>
            </Conversation>
            <div className="border-t border-border p-3">
              <PromptInput onSubmit={send}>
                <PromptInputBody>
                  <PromptInputTextarea placeholder="Message the reviewer assistant…" />
                </PromptInputBody>
                <PromptInputFooter>
                  <span className="text-[10px] text-muted-foreground">Runs on your Claude CLI</span>
                  <PromptInputSubmit status={busy ? "streaming" : undefined} />
                </PromptInputFooter>
              </PromptInput>
            </div>
          </div>
        </aside>
      </div>

      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-8"
          onClick={() => setLightbox(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox} alt="Evidence" className="max-h-full max-w-full rounded-lg border border-border" />
        </div>
      )}
    </main>
  );
}

// Defensive clone so we never mutate the server-passed object.
function report0(r: Report): Report {
  return JSON.parse(JSON.stringify(r));
}

function Field({ label, value, href }: { label: string; value: string | null; href?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="text-brand hover:underline">
            {value ?? "—"}
          </a>
        ) : (
          value ?? "—"
        )}
      </dd>
    </div>
  );
}

function RateBox({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-lg bg-secondary/40 px-3 py-2">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold">{value ?? "—"}</p>
    </div>
  );
}
