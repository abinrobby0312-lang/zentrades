#!/usr/bin/env node
/**
 * Seller Circle lead-sourcing bot.
 *   npm run source -- --week 2026-W51                 # dry run on data/inbox/2026-W51
 *   npm run source -- --week 2026-W51 --enrich        # + Apollo reveals (spends credits)
 *   npm run source -- --week 2026-W51 --enrich --push --record
 */
import { readFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Config } from "./types.ts";
import { runPipeline } from "./pipeline.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const wk = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(wk).padStart(2, "0")}`;
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

async function main() {
  if (flag("help")) {
    console.log(readFileSync(join(ROOT, "README.md"), "utf8").split("## Run it")[1]?.split("\n## ")[0] ?? "See README.md");
    return;
  }
  const cfg: Config = JSON.parse(readFileSync(arg("config") ?? join(ROOT, "config/sourcing.config.json"), "utf8"));
  const week = arg("week") ?? isoWeek(new Date());
  const dataDir = resolve(arg("data") ?? join(ROOT, "data"));
  const inboxDir = resolve(arg("inbox") ?? join(dataDir, "inbox", week));
  const result = await runPipeline(cfg, {
    week,
    inboxDir,
    historyDir: join(dataDir, "history"),
    outDir: resolve(arg("out") ?? join(ROOT, "out", week)),
    enrich: flag("enrich"),
    push: flag("push"),
    record: flag("record"),
    today: new Date().toISOString().slice(0, 10),
    env: process.env,
    log: (m) => console.log(m),
  });
  const s = result.stats;
  console.log(`Qualified ${s.qualified} accounts, rejected ${s.rejected}. Credits planned ${s.creditsPlanned}, spent ${s.creditsSpent}.`);
  for (const e of s.enrichErrors) console.log(`! ${e}`);
  for (const f of result.outFiles) console.log(`→ ${f}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
