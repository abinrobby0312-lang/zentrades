/**
 * Manual setup: a zip of the bot with a ready .env pointing at this team app, behind the team sign-in (middleware).
 *   ?os=windows|mac
 * Most teammates use the one-line install on the Lead Bot page instead. The zip holds the team upload key: share it
 * only inside the team.
 */
import { makeZip } from "@/lib/zip";
import { publicOrigin as originOf } from "@/lib/leadbot";
import { botEntries } from "@/lib/botbundle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    `7. Optional, a daily run:   ${win ? "powershell -ExecutionPolicy Bypass -File scripts\\install-windows-task.ps1 -At 07:30" : "bash scripts/install-mac-schedule.sh 07:30"}`,
    "",
    "Each run's leads show up for you and the team in the Lead Bot page of the team app.",
    "Teammates' leads are skipped automatically, so no one sources the same shop twice.",
    "",
  ].join(win ? "\r\n" : "\n");
}

function publicOrigin(req: Request, url: URL): string {
  return originOf(req.headers, url.origin);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const os = url.searchParams.get("os") === "mac" ? "mac" : "windows";
  const enc = new TextEncoder();
  const entries = botEntries(os);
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
