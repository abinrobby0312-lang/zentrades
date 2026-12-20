#!/usr/bin/env node
/**
 * HubSpot dedupe check, read-only. Run this before trusting a full batch:
 *   npm run check-hubspot                          # samples 25 companies already in your portal
 *   npm run check-hubspot -- --sample 60
 *   npm run check-hubspot -- --domains acme.com,bobsplumbing.com --phones "(617) 555-0101"
 *
 * Sample mode takes real companies from HubSpot and pretends each is a fresh lead, testing each layer on its own:
 * domain only, phone only (typed in a different format than HubSpot has it), and name + city only.
 * Every company with a domain must be caught by the domain layer, and every one with a phone by the phone layer.
 * Anything missed is listed, so you know exactly which records would have slipped through.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Config, FetchFn, Lead } from "./types.ts";
import { blankLead } from "./types.ts";
import { ReadOnlyHubSpot, dedupeAgainstHubSpot, domainProperties } from "./hubspot.ts";
import { normDomain, digits } from "./normalize.ts";
import { loadEnv } from "./cli.ts";
import { teamFromEnv, uploadCheck } from "./team.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export interface CheckRow { label: string; layer: string; expected: boolean; caught: boolean; reason: string }

function lead(p: Partial<Lead>): Lead {
  return { ...blankLead(), name: "Zz Test Lead", city: "Nowhere-City", ...p, status: "New" };
}

/** Show a phone in a different format than HubSpot stores it, to prove formatting doesn't matter. */
export function reformatPhone(stored: string): string {
  const d = digits(stored).slice(-10);
  if (d.length !== 10) return stored;
  const dotted = `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return stored.includes(".") ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : dotted;
}

async function caughtBy(hs: ReadOnlyHubSpot, l: Lead): Promise<Lead> {
  await dedupeAgainstHubSpot([l], hs);
  return l;
}

export async function sampleCheck(hs: ReadOnlyHubSpot, n: number, log: (m: string) => void): Promise<CheckRow[]> {
  // One page of the newest companies that have a domain or phone (single request, never the whole portal).
  const props = ["name", "domain", "website", "phone", "city"];
  const pick = async (prop: string) => (await hs.request("POST", "/crm/v3/objects/companies/search", {
    filterGroups: [{ filters: [{ propertyName: prop, operator: "HAS_PROPERTY" }] }], properties: props,
    sorts: [{ propertyName: "createdate", direction: "DESCENDING" }], limit: Math.min(100, n),
  })).results ?? [];
  const recs = [...await pick("domain"), ...await pick("phone")];
  const unique = [...new Map(recs.map((r: any) => [r.id, r])).values()].slice(0, n);
  log(`Testing ${unique.length} companies from your portal...`);
  const rows: CheckRow[] = [];
  for (const r of unique as any[]) {
    const p = r.properties ?? {};
    const label = `${p.name ?? "(no name)"} [id ${r.id}]`;
    const d = normDomain(p.domain || p.website || "");
    if (d) {
      const l = await caughtBy(hs, lead({ domain: d, website: `https://www.${d}/` }));
      rows.push({ label, layer: `domain ${d}`, expected: true, caught: l.status === "Void", reason: l.reason });
    }
    if (digits(p.phone ?? "").length >= 10) {
      const shown = reformatPhone(p.phone);
      const l = await caughtBy(hs, lead({ phone: shown }));
      rows.push({ label, layer: `phone ${p.phone} typed as ${shown}`, expected: true, caught: l.status === "Void", reason: l.reason });
    }
    if (p.name && p.city) {
      const l = await caughtBy(hs, lead({ name: p.name, city: p.city }));
      const flagged = l.notes.some((x) => x.startsWith("Possible HubSpot match"));
      rows.push({ label, layer: "name + city", expected: false, caught: l.status === "Void" || flagged,
        reason: l.status === "Void" ? l.reason : flagged ? "flagged as possible match" : "" });
    }
  }
  return rows;
}

export async function listCheck(hs: ReadOnlyHubSpot, domains: string[], phones: string[]): Promise<CheckRow[]> {
  const rows: CheckRow[] = [];
  for (const raw of domains) {
    const l = await caughtBy(hs, lead({ domain: normDomain(raw), website: raw }));
    rows.push({ label: raw, layer: "domain", expected: true, caught: l.status === "Void", reason: l.reason });
  }
  for (const raw of phones) {
    const l = await caughtBy(hs, lead({ phone: raw }));
    rows.push({ label: raw, layer: "phone", expected: true, caught: l.status === "Void", reason: l.reason });
  }
  return rows;
}

export function report(rows: CheckRow[], domainProps: string[], calls: number): { text: string; ok: boolean } {
  const must = rows.filter((r) => r.expected);
  const missed = must.filter((r) => !r.caught);
  const name = rows.filter((r) => !r.expected);
  const lines = [
    `HubSpot dedupe check (read-only) — ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
    `Domain properties searched: ${domainProps.join(", ")}`,
    `Domain/phone checks: ${must.length - missed.length} of ${must.length} caught`,
    name.length ? `Name + city (bonus layer, not required): ${name.filter((r) => r.caught).length} of ${name.length} caught or flagged` : "",
    `HubSpot API calls: ${calls} (all reads)`,
    "",
    missed.length ? "MISSED — these would have been delivered as new leads:" : "PASS: every domain and phone was caught.",
    ...missed.map((r) => `  ✗ ${r.label} — ${r.layer}`),
    "",
    "Detail:",
    ...rows.map((r) => `  ${r.caught ? "✓" : r.expected ? "✗" : "·"} ${r.label} — ${r.layer}${r.reason ? ` → ${r.reason}` : ""}`),
  ].filter((x, i, a) => x !== "" || a[i - 1] !== "");
  return { text: lines.join("\n"), ok: missed.length === 0 && must.length > 0 };
}

async function main() {
  const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined; };
  const cfg: Config = JSON.parse(readFileSync(join(ROOT, "config/zt.config.json"), "utf8"));
  const env = { ...loadEnv(join(ROOT, ".env")), ...process.env };
  if (!env.HUBSPOT_TOKEN) throw new Error("HUBSPOT_TOKEN is not set in .env");
  const hs = new ReadOnlyHubSpot(cfg, env.HUBSPOT_TOKEN, globalThis.fetch as unknown as FetchFn);
  hs.pauseMs = 250;
  const domainProps = await domainProperties(hs);
  const domains = (arg("domains") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const phones = (arg("phones") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const rows = domains.length || phones.length
    ? await listCheck(hs, domains, phones)
    : await sampleCheck(hs, Number(arg("sample") ?? 25), (m) => console.log(m));
  const { text, ok } = report(rows, domainProps, hs.calls);
  console.log("\n" + text);
  const out = join(ROOT, "out");
  mkdirSync(out, { recursive: true });
  const file = join(out, `hubspot-check-${new Date().toLocaleDateString("en-CA")}.txt`);
  writeFileSync(file, text + "\n");
  console.log(`\n→ ${file}`);
  const team = teamFromEnv(env);
  if (team) {
    const must = rows.filter((r) => r.expected);
    await uploadCheck(team, globalThis.fetch as unknown as FetchFn, { ok, caught: must.filter((r) => r.caught).length, total: must.length, text })
      .then(() => console.log(`Shared the result with the team: ${team.url}/lead-bot`))
      .catch((e) => console.log(`! Could not share the result with the team app: ${(e as Error).message}`));
  }
  process.exitCode = ok ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(String(e?.message ?? e)); process.exit(1); });
}
