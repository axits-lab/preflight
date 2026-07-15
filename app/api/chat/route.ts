// POST /api/chat  { id, message }
// Plain-language reviewer interaction with a specific report.

import { join } from "node:path";
import { loadReport } from "@/lib/reports";
import { handleReviewerMessage } from "@/lib/engine/reviewer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request) {
  const { id, message } = (await request.json()) as { id?: string; message?: string };
  if (!id || !message) {
    return Response.json({ error: "Missing id or message." }, { status: 400 });
  }
  const report = loadReport(id);
  if (!report) {
    return Response.json({ error: "Report not found." }, { status: 404 });
  }
  const packageDir = join(process.cwd(), "output", id);
  try {
    const result = await handleReviewerMessage(report, message, packageDir);
    return Response.json({
      reply: result.reply,
      changed: result.changed,
      report: result.report,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
