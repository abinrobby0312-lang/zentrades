#!/usr/bin/env node
/**
 * ZenTrades daily lead bot — runs on your own machine, no Claude session needed.
 *   npm run daily                         # even split, today's date
 *   npm run daily -- --mix electrical     # 24 Electrical / 13 / 13
 *   npm run daily -- --mix 20:15:15       # custom Electrical:Plumbing:HVAC
 *   npm run daily -- --headed             # show the Chromium window (debugging)
 */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { BrowserSource, Config, FetchFn, Trade } from "./types.ts";
import { run } from "./run.ts";
import { openChromium } from "./chromium.ts";
import { teamFromEnv, fetchTeamSkip, uploadRun, settledDomains } from "./team.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Tiny .env loader (KEY=value lines), so no dotenv dependency. Real env vars win. */
export function loadEnv(path: string): Record<string, string> {
  const env: Record<string, string> = {};
  if (!existsSync(path)) return env;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith("#")) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

export function parseMix(raw: string | undefined, cfg: Config): { mix: Record<Trade, number>; label: string } {
  const v = (raw ?? "even").toLowerCase();
  if (cfg.mixes[v]) return { mix: cfg.mixes[v], label: v === "even" ? "Even split" : `${v[0].toUpperCase()}${v.slice(1)} first` };
  const m = v.match(/^(\d+):(\d+):(\d+)$/);
  if (m) return { mix: { Electrical: +m[1], Plumbing: +m[2], HVAC: +m[3] }, label: "Custom split" };
  throw new Error(`--mix must be even, electrical, plumbing, hvac or E:P:H (got "${raw}")`);
}

const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined; };
const flag = (n: string) => process.argv.includes(`--${n}`);

async function main() {
  const cfg: Config = JSON.parse(readFileSync(arg("config") ?? join(ROOT, "config/zt.config.json"), "utf8"));
  const env = { ...loadEnv(join(ROOT, ".env")), ...process.env };
  const { mix, label } = parseMix(arg("mix") ?? env.ZT_MIX, cfg);
  const fetchFn = globalThis.fetch as unknown as FetchFn;
  const testOnly = flag("skip-hubspot-test-only");
  // No token (or ZT_HUBSPOT=off): run without the HubSpot check. Leads are still shared and the team list still applies.
  const noHubSpot = !testOnly && (!(env.HUBSPOT_TOKEN ?? "").trim() || /^off$/i.test((env.ZT_HUBSPOT ?? "").trim()));
  if (noHubSpot) console.log("HubSpot check is off (no token): leads are not compared with HubSpot.");
  const team = teamFromEnv(env);
  let teamSkip: Set<string> | undefined;
  if (team && !testOnly) {
    try { teamSkip = await fetchTeamSkip(team, fetchFn); }
    catch (e) { throw new Error(`Could not read the team list from ${team.url} (${(e as Error).message}). Stopping so no one gets a teammate's leads. Check your connection, or ZT_TEAM_KEY.`); }
    console.log(`Team list: ${teamSkip.size} shops already sourced by the team will be skipped.`);
  }
  const date = arg("date") ?? new Date().toLocaleDateString("en-CA");
  const outRoot = resolve(arg("out") ?? join(ROOT, "out"));
  const browser: BrowserSource = await openChromium(cfg, env, { headed: flag("headed") });
  try {
    const result = await run(cfg, {
      today: date,
      mix, mixLabel: arg("mix") || env.ZT_MIX ? label : "Even split (default, unattended run)",
      dataDir: resolve(arg("data") ?? join(ROOT, "data")),
      outRoot,
      env,
      fetchFn,
      teamSkip,
      browser,
      useBbb: !flag("no-bbb"),
      skipHubSpot: testOnly,
      noHubSpot,
      metrosPerRound: Number(arg("metros") ?? 4),
      maxRounds: Number(arg("rounds") ?? 12),
      log: (m) => console.log(m),
      hubspotPauseMs: 250,
    });
    console.log("\n" + result.summary);
    for (const f of result.files) console.log(`→ ${f}`);
    if (team && !testOnly && result.files.length) {
      try {
        const up = await uploadRun(team, fetchFn, join(outRoot, date), date, result.ok, settledDomains(result.leads));
        console.log(`Shared with the team: ${up.leads} leads → ${team.url}/lead-bot`);
      } catch (e) {
        console.log(`! Upload to the team app failed (${(e as Error).message}). Your files are safe in out/${date}/. Retry with: npm run upload -- --date ${date}`);
      }
    }
    process.exitCode = result.ok ? 0 : 1;
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
