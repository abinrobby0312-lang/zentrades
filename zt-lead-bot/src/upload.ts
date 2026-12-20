#!/usr/bin/env node
/** Re-send one day's output to the team app:  npm run upload -- --date 2026-12-20 */
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { FetchFn } from "./types.ts";
import { loadEnv } from "./cli.ts";
import { teamFromEnv, uploadRun } from "./team.ts";
import { readCsv } from "./csv.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const i = process.argv.indexOf("--date");
const date = i >= 0 ? process.argv[i + 1] : new Date().toLocaleDateString("en-CA");
const env = { ...loadEnv(join(ROOT, ".env")), ...process.env };
const team = teamFromEnv(env);
if (!team) { console.error("No team app in .env (ZT_TEAM_URL, ZT_TEAM_KEY, ZT_SDR_NAME)."); process.exit(1); }
const out = join(ROOT, "out", date);
// Settled domains = delivered + rejects/void listed in the rejects file (Backlog stays open).
const delivered = readCsv(join(out, `ZT_leads_${date}_import.csv`)).map((r) => r["Company Domain Name"]);
const rejects = readCsv(join(out, `ZT_rejects_${date}.csv`)).filter((r) => r.Status === "Rejected" || r.Status === "Void").map((r) => r.Domain);
const ok = delivered.length > 0;
uploadRun(team, globalThis.fetch as unknown as FetchFn, out, date, ok, [...new Set([...delivered, ...rejects].filter(Boolean))])
  .then((r) => console.log(`Shared with the team: ${r.leads} leads → ${team.url}/lead-bot`))
  .catch((e) => { console.error(`Upload failed: ${e.message}`); process.exit(1); });
