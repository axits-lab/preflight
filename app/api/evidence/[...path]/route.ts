// GET /api/evidence/<id>/evidence/<file>.png
// Serves generated evidence images from the ./output packages (they live
// outside /public because they are generated artifacts).

import { existsSync, readFileSync } from "node:fs";
import { join, normalize } from "node:path";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  const rel = normalize(path.join("/"));
  if (rel.includes("..")) {
    return new Response("Bad path", { status: 400 });
  }
  const abs = join(process.cwd(), "output", rel);
  if (!existsSync(abs) || !abs.endsWith(".png")) {
    return new Response("Not found", { status: 404 });
  }
  const bytes = readFileSync(abs);
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "image/png", "Cache-Control": "no-cache" },
  });
}
