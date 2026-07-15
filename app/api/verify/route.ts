// POST /api/verify  { file: "Sample-07---HRI-Laptop---exclusion-test.pdf" }
// Runs the verification pipeline and streams ProgressEvents to the browser as
// Server-Sent Events, so the dashboard can show the Claude CLI working live.

import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { runPipeline } from "@/lib/engine/pipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 600;

export async function POST(request: Request) {
  const { file } = (await request.json()) as { file?: string };
  if (!file) {
    return Response.json({ error: "Missing 'file'." }, { status: 400 });
  }
  // Guard against path traversal — only allow files under ./samples.
  const safe = basename(file);
  const pdfPath = join(process.cwd(), "samples", safe);
  if (!existsSync(pdfPath)) {
    return Response.json({ error: `No sample named "${safe}".` }, { status: 404 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: unknown) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      try {
        const gen = runPipeline({ pdfPath, cwd: process.cwd() });
        let next = await gen.next();
        while (!next.done) {
          send(next.value);
          next = await gen.next();
        }
        // The generator's return value is the final Report; `done` also
        // emitted a { type: "done" } event, so just close here.
        controller.close();
      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message : String(err) });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
