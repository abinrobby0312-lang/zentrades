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

export type ExportType = "leads" | "contacts" | "sheet";
export interface ExportQuery { type: ExportType; run?: string; days?: number; sdr?: string }

const DAYS = [7, 30, 90, 365];

export function parseExport(sp: URLSearchParams): ExportQuery | null {
  const t = sp.get("type") ?? "leads";
  const type = t === "contacts" || t === "leads" || t === "sheet" ? t : null;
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

/**
 * The SDR sheet: one row per decision-maker, company columns first, then the contact's. Headers repeat on purpose
 * (Time Zone, Company Domain Name, ...), in the order the team's sheet uses.
 */
export const SHEET_COLUMNS = [
  "Company name", "Company Domain Name", "Phone Number", "Company Email", "Street Address", "City", "State/Region",
  "Postal Code", "Country", "Industry they are from?", "Time Zone", "IST Call Block", "Family Owned", "Employee Size",
  "Using Competitor Product", "Lead Status", "Company Owner", "Contact Owner", "Lead Creator",
  "Email", "First name", "Last Name", "Contact owner", "Job title", "Time Zone", "Phone number", "Lead status",
  "Company Domain Name", "Industry they are from?", "State/Region", "Company name",
] as const;

const hostOf = (u = "") => u.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];

/** Pairs each decision-maker with its company. A company with none (older runs) still gets one row. */
export function sheetRows(runs: RunRecord[]): string[][] {
  const out: string[][] = [];
  for (const r of runs) {
    for (const l of r.leads) {
      const dom = l["Company Domain Name"] || hostOf(l["Website URL"]);
      const mine = r.contacts.filter((c) => (dom && hostOf(c["Website URL"]) === dom) || (c["Company Name"] && c["Company Name"] === l["Company name"]));
      for (const c of mine.length ? mine : [{} as Row]) {
        out.push([
          l["Company name"], dom, l["Phone Number"], l["Email"], l["Street Address"], l["City"], l["State/Region"],
          l["Postal Code"], l["Country/Region"], l["Industry they are from?"], l["Time Zone"], l["IST Call Block"], l["Family Owned"],
          l["Employee Size"], l["Using competitor's product"], l["Lead Status"], l["Company owner"], c["Contact owner"], r.sdr,
          c["Email"], c["First Name"], c["Last Name"], c["Contact owner"], c["Job Title"], l["Time Zone"], c["Phone Number"], c["Lead Status"],
          dom, l["Industry they are from?"], l["State/Region"], l["Company name"],
        ].map((v) => v ?? ""));
      }
    }
  }
  return out;
}

export function arraysToCsv(rows: string[][]): string {
  const esc = (v: string) => { const s = safeCell(v ?? ""); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return rows.map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

/** The runs an export covers: one run, or the last N days (whole team or one SDR). Null if the run is missing. */
export async function runsFor(q: ExportQuery): Promise<RunRecord[] | null> {
  if (q.run) {
    const r = await getRun(q.run);
    return r ? [r] : null;
  }
  return (await listRuns(daysAgo((q.days ?? 30) - 1))).filter((r) => !q.sdr || r.sdr === q.sdr);
}

export async function exportCsv(q: ExportQuery): Promise<{ filename: string; csv: string } | null> {
  const runs = await runsFor(q);
  if (!runs) return null;
  const who = q.run ? q.run.replace(/\//g, "_") : `${q.sdr ? q.sdr.replace(/[^A-Za-z0-9]+/g, "-") : "team"}_last-${q.days}-days`;
  if (q.type === "sheet") {
    runs.sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt)); // oldest first, so a synced sheet grows downwards
    return { filename: `ZT_sheet_${who}.csv`, csv: arraysToCsv([[...SHEET_COLUMNS], ...sheetRows(runs)]) };
  }
  const rows = runs.flatMap((r) => (q.type === "contacts" ? r.contacts : r.leads).map((row) => ({ "Run date": r.date, SDR: r.sdr, ...row })));
  return { filename: `ZT_${q.type}_${who}.csv`, csv: toCsv(rows, ["Run date", "SDR"]) };
}
