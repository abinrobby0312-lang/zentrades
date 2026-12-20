/** npm run check-hubspot uploads its report here so the team can see the dedupe was verified. */
import { NextResponse } from "next/server";
import { botAuthorized, blobConfigured, putPrivate, slug, type CheckRecord } from "@/lib/leadbot";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!botAuthorized(req)) return NextResponse.json({ error: "Bad or missing team key (ZT_TEAM_KEY)" }, { status: 401 });
  if (!blobConfigured()) return NextResponse.json({ error: "Storage is not set up on the team app" }, { status: 503 });
  const b = await req.json().catch(() => null) as Partial<CheckRecord> | null;
  if (!b?.sdr || typeof b.text !== "string") return NextResponse.json({ error: "sdr and text are required" }, { status: 400 });
  const at = new Date().toISOString();
  const id = `${at.slice(0, 10)}/${slug(b.sdr)}-${Date.now()}`;
  const rec: CheckRecord = { id, sdr: b.sdr.slice(0, 60), at, ok: Boolean(b.ok), caught: Number(b.caught) || 0, total: Number(b.total) || 0, text: b.text.slice(0, 50_000) };
  await putPrivate(`checks/${id}.json`, JSON.stringify(rec), "application/json");
  return NextResponse.json({ id });
}
