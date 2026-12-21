/**
 * Signed CSV link for Google Sheets: =IMPORTDATA("…/api/bot/export?type=leads&days=30&sig=…").
 * Sheets can't sign in, so the link carries a signature over its exact query (see src/lib/export.ts).
 */
import { exportCsv, parseExport, verifyExport } from "@/lib/export";
import { botAuthorized } from "@/lib/leadbot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const q = parseExport(sp);
  if (!q) return new Response("Bad export request", { status: 400 });
  if (!verifyExport(q, sp.get("sig")) && !botAuthorized(req)) return new Response("Unauthorized", { status: 401 });
  const r = await exportCsv(q);
  if (!r) return new Response("Not found", { status: 404 });
  return new Response(r.csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });
}
