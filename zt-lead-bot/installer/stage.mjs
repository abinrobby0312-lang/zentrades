#!/usr/bin/env node
/**
 * Gathers what an installed lead bot needs into one folder, for the Windows or Mac installer:
 * src/, config/, that OS's scripts, package.json, README, .env.example and node_modules/playwright-core
 * (so teammates never need npm). Tests, logs, output and any .env are left out.
 *
 *   node installer/stage.mjs --os windows|mac --out <dir>
 */
import { cpSync, mkdirSync, readdirSync, rmSync, lstatSync, existsSync, writeFileSync, readFileSync, mkdtempSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";

const BOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined; };
const os = arg("os");
const out = arg("out") && resolve(arg("out"));
if (!["windows", "mac"].includes(os) || !out) { console.error("usage: node installer/stage.mjs --os windows|mac --out <dir>"); process.exit(2); }

const WINDOWS_ONLY = new Set(["bot.cmd", "run-daily.cmd", "install-windows-task.ps1", "setup-windows.ps1"]);
const MAC_ONLY = new Set(["bot.sh", "run-daily.sh", "install-mac-schedule.sh", "setup-mac.sh"]);

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "scripts"), { recursive: true });
for (const d of ["src", "config"]) cpSync(join(BOT, d), join(out, d), { recursive: true });
for (const f of ["package.json", "README.md", ".env.example"]) cpSync(join(BOT, f), join(out, f));
for (const f of readdirSync(join(BOT, "scripts"))) {
  if ((os === "windows" && MAC_ONLY.has(f)) || (os === "mac" && WINDOWS_ONLY.has(f))) continue;
  cpSync(join(BOT, "scripts", f), join(out, "scripts", f));
}

// playwright-core, installed fresh from npm at the version package.json asks for (no install scripts, no browsers).
const pkg = JSON.parse(readFileSync(join(BOT, "package.json"), "utf8"));
const tmp = mkdtempSync(join(tmpdir(), "ztstage-"));
writeFileSync(join(tmp, "package.json"), JSON.stringify({ name: "stage", private: true, dependencies: { "playwright-core": pkg.optionalDependencies["playwright-core"] } }));
execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["install", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund", "--loglevel=error"], { cwd: tmp, stdio: "inherit", shell: process.platform === "win32" });
rmSync(join(tmp, "node_modules", ".bin"), { recursive: true, force: true }); // CLI links: not used, and they dangle once copied
rmSync(join(tmp, "node_modules", ".package-lock.json"), { force: true });
cpSync(join(tmp, "node_modules"), join(out, "node_modules"), { recursive: true });
rmSync(tmp, { recursive: true, force: true });
if (!existsSync(join(out, "node_modules", "playwright-core", "package.json"))) throw new Error("playwright-core did not stage");

let files = 0, bytes = 0;
const count = (p) => { for (const n of readdirSync(p)) { const q = join(p, n); const s = lstatSync(q); if (s.isDirectory()) count(q); else { files++; bytes += s.size; } } };
count(out);
console.log(`Staged ${os} payload: ${files} files, ${(bytes / 1048576).toFixed(1)} MB → ${out}`);
