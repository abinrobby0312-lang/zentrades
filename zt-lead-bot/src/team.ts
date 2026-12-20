/**
 * Team app link (optional). With ZT_TEAM_URL, ZT_TEAM_KEY and ZT_SDR_NAME in .env:
 *  - before a run, the bot downloads the domains teammates already sourced and skips them;
 *  - after a HubSpot-deduped run, it uploads the files and leads so the team app shows them.
 * If the team link is set up but unreachable before a run, the run stops: otherwise two SDRs could
 * deliver the same shop. Upload failures after a run never lose files: they stay in out/<date>/.
 */
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, basename } from "node:path";
import type { FetchFn, Lead } from "./types.ts";
import { readCsv } from "./csv.ts";

export interface Team { url: string; key: string; sdr: string }

/**
 * A team setup code is "ZT1." + base64url of {"u": team app URL, "k": upload key}. The Lead Bot page shows it to
 * signed-in teammates, and the installers ask for it, so nobody has to copy a URL and a key separately.
 */
export function decodeSetupCode(code: string): { url: string; key: string } {
  const c = code.trim();
  if (!c.startsWith("ZT1.")) throw new Error('That team setup code is not valid: it should start with "ZT1." (copy it again from the Lead Bot page).');
  let d: any;
  try { d = JSON.parse(Buffer.from(c.slice(4), "base64url").toString("utf8")); } catch { d = null; }
  if (!d || typeof d.u !== "string" || typeof d.k !== "string" || !d.u || !d.k) throw new Error("That team setup code is damaged: copy it again from the Lead Bot page.");
  return { url: d.u, key: d.k };
}

export function encodeSetupCode(url: string, key: string): string {
  return "ZT1." + Buffer.from(JSON.stringify({ u: url.replace(/\/+$/, ""), k: key })).toString("base64url");
}

export function teamFromEnv(env: Record<string, string | undefined>): Team | null {
  const code = (env.ZT_SETUP_CODE ?? "").trim();
  const fromCode = code && !(env.ZT_TEAM_URL ?? "").trim() && !(env.ZT_TEAM_KEY ?? "").trim() ? decodeSetupCode(code) : null;
  const url = (fromCode?.url ?? env.ZT_TEAM_URL ?? "").trim().replace(/\/+$/, "");
  const key = (fromCode?.key ?? env.ZT_TEAM_KEY ?? "").trim();
  const sdr = (env.ZT_SDR_NAME ?? "").trim();
  if (!url && !key) return null;
  const missing = [!url && "ZT_TEAM_URL", !key && "ZT_TEAM_KEY", !sdr && "ZT_SDR_NAME"].filter(Boolean);
  if (missing.length) throw new Error(`Team app is half set up: add ${missing.join(", ")} to .env (or remove ZT_TEAM_URL/ZT_TEAM_KEY to run solo).`);
  if (!/^https?:\/\//.test(url)) throw new Error("ZT_TEAM_URL must start with https://");
  return { url, key, sdr };
}

async function call(t: Team, fetchFn: FetchFn, path: string, body?: unknown): Promise<any> {
  const r = await fetchFn(`${t.url}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${t.key}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data: any = {};
  try { data = JSON.parse(text); } catch { /* not JSON */ }
  if (!r.ok) throw new Error(`team app ${path} HTTP ${r.status}: ${data.error ?? text.slice(0, 150)}`);
  return data;
}

export async function fetchTeamSkip(t: Team, fetchFn: FetchFn): Promise<Set<string>> {
  const d = await call(t, fetchFn, "/api/bot/team-skip");
  return new Set<string>((d.domains ?? []).map((x: string) => x.toLowerCase()));
}

/** Domains this run settled: delivered, rejected or already in HubSpot. Backlog stays available to the team. */
export function settledDomains(leads: Lead[]): string[] {
  return [...new Set(leads.filter((l) => l.domain && ["New", "Rejected", "Void"].includes(l.status)).map((l) => l.domain))];
}

/** Upload one day's output folder (files written by run.ts). */
export async function uploadRun(t: Team, fetchFn: FetchFn, outDir: string, date: string, ok: boolean, teamSkip: string[]): Promise<{ id: string; leads: number }> {
  if (!existsSync(outDir)) throw new Error(`no output folder ${outDir}`);
  const names = readdirSync(outDir);
  if (names.some((n) => n.includes("NOT_DEDUPED"))) throw new Error("this run was not deduped against HubSpot, so it is not shared");
  const pick = (re: RegExp) => names.find((n) => re.test(n));
  const companies = pick(new RegExp(`^ZT_leads_${date}_import\\.csv$`));
  if (!companies) throw new Error(`no ZT_leads_${date}_import.csv in ${outDir}`);
  const contacts = pick(new RegExp(`^ZT_contacts_${date}_import\\.csv$`));
  const files = [pick(/\.xlsx$/), companies, contacts, pick(/^ZT_rejects_.*\.csv$/), pick(/^summary\.txt$/)].filter((n): n is string => Boolean(n));
  return call(t, fetchFn, "/api/bot/runs", {
    sdr: t.sdr, date, ok, deduped: true,
    summary: existsSync(join(outDir, "summary.txt")) ? readFileSync(join(outDir, "summary.txt"), "utf8") : "",
    leads: readCsv(join(outDir, companies)),
    contacts: contacts ? readCsv(join(outDir, contacts)) : [],
    teamSkip,
    files: files.map((n) => ({ name: basename(n), base64: readFileSync(join(outDir, n)).toString("base64") })),
  });
}

export async function uploadCheck(t: Team, fetchFn: FetchFn, report: { ok: boolean; caught: number; total: number; text: string }): Promise<void> {
  await call(t, fetchFn, "/api/bot/checks", { sdr: t.sdr, ...report });
}
