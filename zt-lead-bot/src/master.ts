/**
 * claude/zt_master_reference.csv equivalent: every domain that must not be sourced again
 * (Void, Rejected, Spare, Backlog — delivered leads are NOT listed, per the skill), plus the
 * delivered domains of earlier runs (read from out/<date>/ZT_leads_*_import.csv).
 * Backlog = qualified, confirmed not in HubSpot, not delivered: allowed back in first.
 */
import { existsSync, readdirSync, writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { readCsv, toCsv, pick } from "./csv.ts";
import { normDomain, timeZoneOf } from "./normalize.ts";
import type { Config, Lead } from "./types.ts";

export const MASTER_HEADER = ["Domain", "Status", "Company", "City", "State", "Phone", "Trade", "Reason", "Date"];

export interface Master { rows: string[][]; skip: Set<string>; backlog: Set<string> }

export function loadMaster(path: string, outRoot: string): Master {
  const rows = readCsv(path).map((r) => MASTER_HEADER.map((h) => pick(r, h)));
  const skip = new Set<string>();
  const backlog = new Set<string>();
  for (const r of rows) {
    const d = normDomain(r[0]);
    if (!d) continue;
    if (r[1] === "Backlog") backlog.add(d); else skip.add(d);
  }
  if (existsSync(outRoot)) {
    for (const dir of readdirSync(outRoot)) {
      const full = join(outRoot, dir);
      for (const f of existsSync(full) && !f_is_file(full) ? readdirSync(full) : []) {
        if (/^ZT_leads_.*_import\.csv$/.test(f)) {
          for (const r of readCsv(join(full, f))) { const d = normDomain(pick(r, "Company Domain Name")); if (d) skip.add(d); }
        }
      }
    }
  }
  for (const d of backlog) skip.delete(d);
  return { rows, skip, backlog };
}

function f_is_file(p: string): boolean {
  try { readdirSync(p); return false; } catch { return true; }
}

export function writeMaster(path: string, m: Master, leads: Lead[], today: string): number {
  const byDomain = new Map(m.rows.map((r) => [normDomain(r[0]), r]));
  let added = 0;
  for (const l of leads) {
    if (!l.domain || l.status === "New") continue; // delivered leads are not listed
    const prev = byDomain.get(l.domain);
    if (prev && prev[1] !== "Backlog") continue;
    byDomain.set(l.domain, [l.domain, l.status, l.name, l.city, l.state, l.phone, l.mainTrade ?? "", l.reason, today]);
    if (!prev) added++;
  }
  // A delivered backlog domain leaves the backlog: it is now in an import file.
  for (const l of leads) if (l.status === "New" && byDomain.get(l.domain)?.[1] === "Backlog") byDomain.delete(l.domain);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, toCsv(MASTER_HEADER, [...byDomain.values()]));
  return added;
}

/** Metro rotation: least-recently-used first, interleaved across time zones (no back-to-back cities). */
export function pickMetros(cfg: Config, statePath: string, count: number): [string, string][] {
  const state: { used: string[] } = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : { used: [] };
  const lastUse = (m: [string, string]) => state.used.lastIndexOf(`${m[0]}, ${m[1]}`);
  const sorted = [...cfg.metros].sort((a, b) => lastUse(a) - lastUse(b));
  const byTz = new Map<string, [string, string][]>();
  for (const m of sorted) {
    const tz = timeZoneOf(m[1]);
    byTz.set(tz, [...(byTz.get(tz) ?? []), m]);
  }
  const tzOrder = [...byTz.keys()].sort((a, b) => lastUse(byTz.get(a)![0]) - lastUse(byTz.get(b)![0]));
  const out: [string, string][] = [];
  while (out.length < count && [...byTz.values()].some((v) => v.length)) {
    for (const tz of tzOrder) {
      const next = byTz.get(tz)!.shift();
      if (next && out.length < count) out.push(next);
    }
  }
  return out;
}

export function markMetrosUsed(statePath: string, metros: [string, string][]): void {
  const state: { used: string[] } = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : { used: [] };
  state.used.push(...metros.map((m) => `${m[0]}, ${m[1]}`));
  state.used = state.used.slice(-500);
  mkdirSync(dirname(statePath), { recursive: true });
  writeFileSync(statePath, JSON.stringify(state, null, 2));
}
