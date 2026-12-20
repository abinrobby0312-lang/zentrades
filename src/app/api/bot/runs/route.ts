/** The local bot uploads each finished (HubSpot-deduped) run here. Auth: Bearer TEAM_UPLOAD_KEY. */
import { NextResponse } from "next/server";
import { botAuthorized, blobConfigured, putPrivate, slug, type RunRecord, type Row } from "@/lib/leadbot";

export const runtime = "nodejs";

interface Upload {
  sdr: string; date: string; ok: boolean; summary: string; deduped: boolean;
  leads: Row[]; contacts: Row[]; teamSkip: string[];
  files: { name: string; base64: string }[];
}

const FILE_RE = /^[\w.-]+\.(xlsx|csv|txt)$/;
const TYPES: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv; charset=utf-8", txt: "text/plain; charset=utf-8",
};

export async function POST(req: Request) {
  if (!botAuthorized(req)) return NextResponse.json({ error: "Bad or missing team key (ZT_TEAM_KEY)" }, { status: 401 });
  if (!blobConfigured()) return NextResponse.json({ error: "Storage is not set up on the team app (BLOB_READ_WRITE_TOKEN)" }, { status: 503 });
  let u: Upload;
  try { u = await req.json(); } catch { return NextResponse.json({ error: "Body must be JSON" }, { status: 400 }); }
  if (!u.sdr?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(u.date ?? "")) return NextResponse.json({ error: "sdr and date (YYYY-MM-DD) are required" }, { status: 400 });
  if (!u.deduped) return NextResponse.json({ error: "Only runs deduped against HubSpot can be shared" }, { status: 400 });
  if (!Array.isArray(u.leads) || !Array.isArray(u.files) || u.files.some((f) => !FILE_RE.test(f.name))) {
    return NextResponse.json({ error: "leads[] and files[] (xlsx/csv/txt names) are required" }, { status: 400 });
  }
  const id = `${u.date}/${slug(u.sdr)}-${Date.now()}`;
  const files: RunRecord["files"] = [];
  for (const f of u.files) {
    const buf = Buffer.from(f.base64, "base64");
    const pathname = `runs/${id}/${f.name}`;
    await putPrivate(pathname, buf, TYPES[f.name.split(".").pop()!]);
    files.push({ name: f.name, pathname, size: buf.length });
  }
  const rec: RunRecord = {
    id, sdr: u.sdr.trim().slice(0, 60), date: u.date, uploadedAt: new Date().toISOString(), ok: Boolean(u.ok),
    summary: String(u.summary ?? "").slice(0, 20_000), leads: u.leads.slice(0, 500), contacts: (u.contacts ?? []).slice(0, 2000),
    teamSkip: (u.teamSkip ?? []).map(String).filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)).slice(0, 5000), files,
  };
  await putPrivate(`runs/${id}/run.json`, JSON.stringify(rec), "application/json");
  return NextResponse.json({ id, leads: rec.leads.length });
}
