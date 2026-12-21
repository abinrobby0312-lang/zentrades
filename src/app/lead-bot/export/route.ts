/** CSV download of a run or of recent runs (leads or contacts). Behind the team sign-in (middleware). */
import { exportCsv, parseExport } from "@/lib/export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = parseExport(new URL(req.url).searchParams);
  if (!q) return new Response("Bad export request", { status: 400 });
  const r = await exportCsv(q);
  if (!r) return new Response("Not found", { status: 404 });
  // The byte-order mark makes Excel read the file as UTF-8 (Google Sheets ignores it).
  return new Response(`\uFEFF${r.csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${r.filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
