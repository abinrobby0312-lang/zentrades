/**
 * Team lead-bot storage (server only). Runs uploaded by each SDR's local bot are kept in a PRIVATE
 * Vercel Blob store; nothing here is reachable without the team access code (pages) or the upload key (bot).
 *   runs/<date>/<sdr>-<epoch>/run.json   + the run's files next to it
 *   checks/<date>/<sdr>-<epoch>.json     HubSpot dedupe check reports
 */
import "server-only";
import { put, list, get } from "@vercel/blob";
import { timingSafeEqual, createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";

export type Row = Record<string, string>;

export interface RunRecord {
  id: string;              // "<date>/<sdr>-<epoch>"
  sdr: string;
  date: string;
  uploadedAt: string;
  ok: boolean;             // bot's pre-send checks passed
  summary: string;
  leads: Row[];            // import CSV rows (30 columns)
  contacts: Row[];
  teamSkip: string[];      // domains delivered / rejected / void in this run
  files: { name: string; pathname: string; size: number }[];
}

export interface CheckRecord { id: string; sdr: string; at: string; ok: boolean; caught: number; total: number; text: string }

export const blobConfigured = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);
export const accessConfigured = () => Boolean(process.env.TEAM_ACCESS_CODE);

/** Cookie value for a logged-in teammate: a hash of the access code, so changing the code logs everyone out. */
export const teamCookieName = "zt_team";
export function teamCookieValue(code = process.env.TEAM_ACCESS_CODE ?? ""): string {
  return createHash("sha256").update(`zt-team:${code}`).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Bot requests carry "Authorization: Bearer <TEAM_UPLOAD_KEY>". */
export function botAuthorized(req: Request): boolean {
  const key = process.env.TEAM_UPLOAD_KEY;
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  return Boolean(key) && safeEqual(got, key!);
}

export const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "sdr";

async function listAll(prefix: string) {
  const out: { pathname: string; uploadedAt: Date; size: number }[] = [];
  let cursor: string | undefined;
  do {
    const r = await list({ prefix, cursor, limit: 1000 });
    out.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
}

async function readJson<T>(pathname: string): Promise<T | null> {
  const r = await get(pathname, { access: "private", useCache: false });
  if (!r || r.statusCode !== 200) return null;
  return JSON.parse(await new Response(r.stream).text()) as T;
}

export async function putPrivate(pathname: string, body: string | Buffer, contentType: string) {
  return put(pathname, body, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: true });
}

export async function listRuns(sinceDate = "0000-00-00"): Promise<RunRecord[]> {
  if (!blobConfigured()) return [];
  const blobs = (await listAll("runs/")).filter((b) => b.pathname.endsWith("/run.json") && b.pathname.slice(5, 15) >= sinceDate);
  const runs = await Promise.all(blobs.map((b) => readJson<RunRecord>(b.pathname)));
  return runs.filter((r): r is RunRecord => Boolean(r)).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

export async function getRun(id: string): Promise<RunRecord | null> {
  if (!blobConfigured() || !/^\d{4}-\d{2}-\d{2}\/[a-z0-9-]+-\d+$/.test(id)) return null;
  return readJson<RunRecord>(`runs/${id}/run.json`);
}

export async function listChecks(): Promise<CheckRecord[]> {
  if (!blobConfigured()) return [];
  const blobs = (await listAll("checks/")).filter((b) => b.pathname.endsWith(".json"));
  const recs = await Promise.all(blobs.map((b) => readJson<CheckRecord>(b.pathname)));
  return recs.filter((r): r is CheckRecord => Boolean(r)).sort((a, b) => b.at.localeCompare(a.at));
}

/** Stream a stored file (run outputs only) for an authenticated teammate. */
export async function streamFile(pathname: string) {
  if (!/^(runs|checks)\/[\w./-]+$/.test(pathname) || pathname.includes("..")) return null;
  const r = await get(pathname, { access: "private", useCache: false });
  return r && r.statusCode === 200 ? r : null;
}

/** Domains any teammate has already delivered, rejected or found in HubSpot. Backlog stays open to everyone. */
export async function teamSkipDomains(): Promise<{ domains: string[]; runs: number }> {
  const runs = await listRuns();
  return { domains: [...new Set(runs.flatMap((r) => r.teamSkip ?? []))].sort(), runs: runs.length };
}

/** The address teammates reach this app at (Vercel passes it in x-forwarded-*). */
export function publicOrigin(h: Headers, fallback = "http://localhost:3000"): string {
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return fallback;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto.split(",")[0].trim()}://${host.split(",")[0].trim()}`;
}

/**
 * The team setup code SDRs paste into the installer: "ZT1." + base64url of {u: app URL, k: upload key}.
 * Same format as decodeSetupCode in zt-lead-bot/src/team.ts. Shown only behind the team sign-in.
 */
export function setupCode(origin: string): string | null {
  const key = process.env.TEAM_UPLOAD_KEY;
  if (!key) return null;
  return "ZT1." + Buffer.from(JSON.stringify({ u: origin.replace(/\/+$/, ""), k: key })).toString("base64url");
}

/** Installers built by .github/workflows/lead-bot-installers.yml and committed to installers/lead-bot/. */
export const INSTALLERS = {
  windows: { file: "ZenTrades-Lead-Bot-Setup.exe", type: "application/vnd.microsoft.portable-executable" },
  mac: { file: "ZenTrades-Lead-Bot.pkg", type: "application/octet-stream" },
} as const;
export function installerPath(os: keyof typeof INSTALLERS): string {
  return join(process.cwd(), "installers", "lead-bot", INSTALLERS[os].file);
}
export function installerReady(os: keyof typeof INSTALLERS): boolean {
  return existsSync(installerPath(os));
}
