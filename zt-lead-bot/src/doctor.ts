/**
 * Setup check: is this computer ready to run the lead bot?  npm run doctor  (add --offline to skip network checks)
 * Checks Node, the settings in .env, the team link, and that a browser can be started. Reads nothing from HubSpot
 * beyond a token check, and changes nothing anywhere. The installers run it right after installing.
 */
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./cli.ts";
import { teamFromEnv } from "./team.ts";
import { launchChromium } from "./chromium.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export interface Check { name: string; ok: boolean; detail: string }

export async function doctor(env: Record<string, string | undefined>, offline: boolean, fetchFn: typeof fetch = fetch): Promise<Check[]> {
  const out: Check[] = [];
  const add = (name: string, ok: boolean, detail: string) => out.push({ name, ok, detail });

  const [maj, min] = process.versions.node.split(".").map(Number);
  add("Node.js", maj > 22 || (maj === 22 && min >= 6), `version ${process.versions.node} (22.6 or newer needed)`);

  const sdr = (env.ZT_SDR_NAME ?? "").trim();
  add("Your name", Boolean(sdr), sdr ? sdr : "ZT_SDR_NAME is empty in settings (.env)");

  const token = (env.HUBSPOT_TOKEN ?? "").trim();
  if (!token || /^off$/i.test((env.ZT_HUBSPOT ?? "").trim())) add("HubSpot check", true, "off (no token): leads are not compared with HubSpot");
  else if (offline) add("HubSpot token", true, "present (not checked: offline)");
  else {
    try {
      const r = await fetchFn("https://api.hubapi.com/crm/v3/objects/companies?limit=1", { headers: { Authorization: `Bearer ${token}` } });
      add("HubSpot token", r.ok, r.ok ? "accepted by HubSpot (read access to companies)" : `HubSpot answered HTTP ${r.status}: check the token and its read scopes`);
    } catch (e) { add("HubSpot token", false, `could not reach HubSpot (${(e as Error).message})`); }
  }

  try {
    const team = teamFromEnv(env);
    if (!team) add("Team link", true, "not set up: runs stay on this computer only");
    else if (offline) add("Team link", true, `${team.url} (not checked: offline)`);
    else {
      try {
        const r = await fetchFn(`${team.url}/api/bot/team-skip`, { headers: { Authorization: `Bearer ${team.key}` } });
        add("Team link", r.ok, r.ok ? `${team.url} accepted this computer` : `${team.url} answered HTTP ${r.status}: copy the team setup code again from the Lead Bot page`);
      } catch (e) { add("Team link", false, `could not reach ${team.url} (${(e as Error).message})`); }
    }
  } catch (e) { add("Team link", false, (e as Error).message); }

  try {
    const browser = await launchChromium(env, false);
    const page = await browser.newPage();
    await page.setContent("<p>ok</p>");
    const version = browser.version?.() ?? "";
    await browser.close();
    add("Browser", true, `started headless${version ? ` (${version})` : ""}`);
  } catch (e) { add("Browser", false, `${(e as Error).message.split("\n")[0]} — install Google Chrome, or Microsoft Edge`); }

  return out;
}

async function main() {
  const env = { ...loadEnv(join(ROOT, ".env")), ...process.env };
  const checks = await doctor(env, process.argv.includes("--offline"));
  for (const c of checks) console.log(`${c.ok ? "OK  " : "FIX "} ${c.name.padEnd(14)} ${c.detail}`);
  const bad = checks.filter((c) => !c.ok).length;
  console.log(bad ? `\n${bad} thing(s) to fix before the bot can run.` : "\nAll set: this computer is ready to run the lead bot.");
  process.exitCode = bad ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
