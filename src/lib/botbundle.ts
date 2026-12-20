/**
 * The bot's files, as handed to a teammate's computer (server only). Read from zt-lead-bot/ in this deployment,
 * so every install gets the bot that matches this app. Never includes .env, leads, logs or downloaded Node.
 */
import "server-only";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { ZipEntry } from "@/lib/zip";

export type BotOs = "windows" | "mac";
export const botRoot = () => join(process.cwd(), "zt-lead-bot");

const SKIP_DIRS = new Set(["node_modules", "data", "out", "logs", ".git", "node"]);
const SKIP_TOP = new Set(["build", "installer"]);
const ONLY_WINDOWS = ["bot.cmd", "run-daily.cmd", "install-windows-task.ps1", "setup-windows.ps1", "install-windows.ps1", "uninstall-windows.ps1"].map((f) => `scripts/${f}`);
const ONLY_MAC = ["bot.sh", "run-daily.sh", "install-mac-schedule.sh", "setup-mac.sh", "install-mac.sh", "uninstall-mac.sh"].map((f) => `scripts/${f}`);

function walk(dir: string, root: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (!SKIP_DIRS.has(name) && !(dir === root && SKIP_TOP.has(name))) walk(p, root, out); }
    else if (name !== ".env" && !name.endsWith(".log")) out.push(relative(root, p).split("\\").join("/"));
  }
  return out;
}

/** Zip entries under "zt-lead-bot/" for one OS (the other OS's launch scripts left out). */
export function botEntries(os: BotOs): ZipEntry[] {
  const root = botRoot();
  const drop = os === "windows" ? ONLY_MAC : ONLY_WINDOWS;
  return walk(root, root)
    .filter((f) => !drop.includes(f))
    .sort()
    .map((f) => ({ name: `zt-lead-bot/${f}`, data: readFileSync(join(root, f)), mode: f.endsWith(".sh") ? 0o100755 : 0o100644 }));
}

/** An install script with this app's address filled in. */
export function installScript(os: BotOs, origin: string): string {
  const file = os === "windows" ? "install-windows.ps1" : "install-mac.sh";
  return readFileSync(join(botRoot(), "scripts", file), "utf8").replaceAll("__ZT_APP__", origin.replace(/\/+$/, ""));
}
