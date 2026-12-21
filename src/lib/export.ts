/**
 * Lead exports: CSV of one run, or of the last N days (whole team or one SDR), as leads or contacts.
 * Two ways in:
 *  - /lead-bot/export?…            behind the team sign-in, downloads a file (opens in Excel or Google Sheets);
 *  - /api/bot/export?…&sig=…       a signed link for Google Sheets' =IMPORTDATA(…), which can't sign in. The
 *    signature (HMAC with the team upload key) covers the exact query, so a link can't be widened to other data.
 *    Rotating TEAM_UPLOAD_KEY turns old links off.
 */
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getRun, listRuns, type Row, type RunRecord } from "@/lib/leadbot";

export type ExportType = "leads" | "contacts";
export interface ExportQuery { type: ExportType; run?: string; days?: number; sdr?: string }

const DAYS = [7, 30, 90, 365];

export function parseExport(sp: URLSearchParams): ExportQuery | null {
  const type = sp.get("type") === "contacts" ? "contacts" : sp.get("type") === "leads" || !sp.get("type") ? "leads" : null;
  if (!type) return null;
  const run = sp.get("run") ?? undefined;
  if (run) return /^\d{4}-\d{2}-\d{2}\/[a-z0-9-]+-\d+$/.test(run) ? { type, run } : null;
  const days = Number(sp.get("days") ?? 30);
  if (!DAYS.includes(days)) return null;
  const sdr = sp.get("sdr")?.trim().slice(0, 80) || undefined;
  return { type, days, sdr };
}

/** Canonical query string (fixed order), the thing that gets signed. */
export function exportQueryString(q: ExportQuery): string {
  const p = new URLSearchParams({ type: q.type });
  if (q.run) p.set("run", q.run);
  else { p.set("days", String(q.days ?? 30)); if (q.sdr) p.set("sdr", q.sdr); }
  return p.toString();
}

function hmac(q: ExportQuery, key: string) {
  return createHmac("sha256", key).update(`zt-export:${exportQueryString(q)}`).digest("hex").slice(0, 32);
}

export function signExport(q: ExportQuery): string | null {
  const key = process.env.TEAM_UPLOAD_KEY;
  return key ? hmac(q, key) : null;
}

export function verifyExport(q: ExportQuery, sig: string | null): boolean {
  const key = process.env.TEAM_UPLOAD_KEY;
  if (!key || !sig || !/^[0-9a-f]{32}$/.test(sig)) return false;
  const want = Buffer.from(hmac(q, key)), got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** A cell that a spreadsheet would read as a formula is kept as text. Phone numbers (+1 …) are left alone. */
const safeCell = (v: string) => (/^[=@\t\r]/.test(v) || /^[+-][^\d\s(]/.test(v) ? `'${v}` : v);

export function toCsv(rows: Row[], lead: string[] = []): string {
  const cols = [...lead];
  for (const r of rows) for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k);
  const esc = (v: unknown) => {
    const s = safeCell(String(v ?? ""));
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map(esc).join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\r\n") + "\r\n";
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

export async function exportCsv(q: ExportQuery): Promise<{ filename: string; csv: string } | null> {
  let runs: RunRecord[];
  if (q.run) {
    const r = await getRun(q.run);
    if (!r) return null;
    runs = [r];
  } else {
    runs = (await listRuns(daysAgo((q.days ?? 30) - 1))).filter((r) => !q.sdr || r.sdr === q.sdr);
  }
  const rows = runs.flatMap((r) => (q.type === "contacts" ? r.contacts : r.leads).map((row) => ({ "Run date": r.date, SDR: r.sdr, ...row })));
  const who = q.run ? q.run.replace(/\//g, "_") : `${q.sdr ? q.sdr.replace(/[^A-Za-z0-9]+/g, "-") : "team"}_last-${q.days}-days`;
  return { filename: `ZT_${q.type}_${who}.csv`, csv: toCsv(rows, ["Run date", "SDR"]) };
}
