/**
 * Hands a teammate the bot as a zip, for Windows or Mac, with a ready .env pointing at this team app.
 * Behind the team sign-in (middleware). The zip holds the team upload key: share it only inside the team.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { makeZip, type ZipEntry } from "@/lib/zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SKIP_DIRS = new Set(["node_modules", "data", "out", "logs", ".git"]);
const ONLY_WINDOWS = ["scripts/run-daily.cmd", "scripts/install-windows-task.ps1"];
const ONLY_MAC = ["scripts/run-daily.sh", "scripts/install-mac-schedule.sh"];

function walk(dir: string, root: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (!SKIP_DIRS.has(name)) walk(p, root, out); }
    else if (name !== ".env" && !name.endsWith(".log")) out.push(relative(root, p).split("\\").join("/"));
  }
  return out;
}

function startHere(os: "windows" | "mac"): string {
  const win = os === "windows";
  return [
    `ZenTrades lead bot — ${win ? "Windows" : "Mac"} setup (once, about 10 minutes)`,
    "",
    "1. Install Node.js 22 LTS from https://nodejs.org",
    `2. Browser: ${win ? "Microsoft Edge (already on Windows) or Google Chrome" : "Google Chrome (or Microsoft Edge for Mac)"} — nothing else to install.`,
    `3. Open ${win ? "PowerShell" : "Terminal"} in this folder and run:   npm install`,
    "4. Open the file .env in this folder and fill in:",
    "     HUBSPOT_TOKEN=   your HubSpot private-app token (read scopes only, see README)",
    "     ZT_SDR_NAME=     your name, as the team should see it",
    "   ZT_TEAM_URL and ZT_TEAM_KEY are already filled in. Don't share this folder outside the team.",
    "5. Check the HubSpot dedupe against the real portal:   npm run check-hubspot",
    "6. First run, with the browser visible:   npm run daily:headed",
    `7. Schedule it daily:   ${win ? "powershell -ExecutionPolicy Bypass -File scripts\\install-windows-task.ps1 -At 07:30" : "bash scripts/install-mac-schedule.sh 07:30"}`,
    "",
    "Each run's leads show up for you and the team in the Lead Bot page of the team app.",
    "Teammates' leads are skipped automatically, so no one sources the same shop twice.",
    "",
  ].join(win ? "\r\n" : "\n");
}

/** The address teammates reach this app at (Vercel passes it in x-forwarded-*). */
function publicOrigin(req: Request, url: URL): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto.split(",")[0]}://${host.split(",")[0]}`;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const os = url.searchParams.get("os") === "mac" ? "mac" : "windows";
  const root = join(process.cwd(), "zt-lead-bot");
  const enc = new TextEncoder();
  const drop = os === "windows" ? ONLY_MAC : ONLY_WINDOWS;
  const entries: ZipEntry[] = walk(root, root)
    .filter((f) => !drop.includes(f))
    .sort()
    .map((f) => ({ name: `zt-lead-bot/${f}`, data: readFileSync(join(root, f)), mode: f.endsWith(".sh") ? 0o100755 : 0o100644 }));
  const nl = os === "windows" ? "\r\n" : "\n";
  const env = [
    "# Your settings. Never commit or share this file outside the team.",
    "HUBSPOT_TOKEN=",
    "ZT_SDR_NAME=",
    `ZT_TEAM_URL=${publicOrigin(req, url)}`,
    `ZT_TEAM_KEY=${process.env.TEAM_UPLOAD_KEY ?? ""}`,
    "ZT_MIX=even",
    "",
  ].join(nl);
  entries.push({ name: "zt-lead-bot/.env", data: enc.encode(env) }, { name: "zt-lead-bot/START-HERE.txt", data: enc.encode(startHere(os)) });
  const zip = makeZip(entries);
  return new Response(Buffer.from(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="zt-lead-bot-${os}.zip"`,
      "Cache-Control": "private, no-store",
    },
  });
}
