import { mkdirSync, appendFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Account, Config, Rejection } from "./types.ts";
import { readCsv, writeCsv, pick } from "./csv.ts";
import { sourceD2C } from "./lanes/d2c.ts";
import { sourceBSR } from "./lanes/bsr.ts";
import { sourceNewReleases } from "./lanes/newReleases.ts";
import { sourceHighIntent } from "./lanes/highIntent.ts";
import { qualify } from "./qualify.ts";
import { buildHistory, dedupeAcrossLanes, applyHistory } from "./dedupe.ts";
import { scoreAccount } from "./score.ts";
import { allocate, countryBudget, type LedgerRow } from "./budget.ts";
import { enrichWithApollo, type FetchFn } from "./connectors/apollo.ts";
import { pushToZoho, zohoToken, type ZohoCreds } from "./connectors/zoho.ts";
import { MASTER_LIST_HEADER, masterListRows, rejectionRows, summaryMarkdown, type RunStats } from "./output.ts";

export interface RunOptions {
  week: string;
  inboxDir: string;       // folder with this week's lane CSVs
  historyDir: string;     // worked_accounts.csv, suppression.csv, credit_ledger.csv
  outDir: string;
  enrich: boolean;        // call Apollo (spends credits)
  push: boolean;          // write to Zoho
  record: boolean;        // append delivered accounts + credits to history
  today: string;
  env: Record<string, string | undefined>;
  fetchFn?: FetchFn;
  log?: (msg: string) => void;
}

export interface RunResult { accounts: Account[]; rejects: Rejection[]; stats: RunStats; outFiles: string[] }

export async function runPipeline(cfg: Config, o: RunOptions): Promise<RunResult> {
  const log = o.log ?? (() => {});
  const fetchFn = o.fetchFn ?? (globalThis.fetch as unknown as FetchFn);
  const rejects: Rejection[] = [];

  // Phase 1 — lead sources
  const lanes = {
    D2C: cfg.lanes.D2C.enabled ? sourceD2C(o.inboxDir, cfg) : [],
    BSR: cfg.lanes.BSR.enabled ? sourceBSR(o.inboxDir, cfg, rejects) : [],
    NEW_RELEASES: cfg.lanes.NEW_RELEASES.enabled ? sourceNewReleases(o.inboxDir, cfg, rejects) : [],
    HIGH_INTENT: cfg.lanes.HIGH_INTENT.enabled ? sourceHighIntent(o.inboxDir, cfg, rejects) : [],
  };
  const sourcedByLane = Object.fromEntries(
    Object.entries(lanes).map(([k, v]) => [cfg.lanes[k as keyof typeof lanes].tag, v.length]),
  );
  log(`Sourced: ${JSON.stringify(sourcedByLane)}`);

  // Qualify -> dedupe across lanes -> history / suppression
  let accounts = qualify(Object.values(lanes).flat(), cfg, rejects);
  accounts = dedupeAcrossLanes(accounts);
  const history = buildHistory(
    readCsv(join(o.historyDir, "worked_accounts.csv")),
    readCsv(join(o.historyDir, "suppression.csv")),
  );
  accounts = applyHistory(accounts, history, cfg, rejects);

  // Phase 2 — audit fields + score
  for (const a of accounts) scoreAccount(a, cfg);
  accounts.sort((x, y) => x.country.localeCompare(y.country) || y.score - x.score);

  // Apollo budget + enrichment
  const ledger: LedgerRow[] = readCsv(join(o.historyDir, "credit_ledger.csv")).map((r) => ({
    week: pick(r, "week"), country: pick(r, "country"), lane: pick(r, "lane"), credits: Number(pick(r, "credits")) || 0,
  }));
  const budgets = cfg.countries.map((c) => countryBudget(c, o.week, ledger, cfg));
  const grant = allocate(accounts, budgets, cfg);
  let creditsPlanned = 0;
  let creditsSpent = 0;
  const enrichErrors: string[] = [];
  const apiKey = o.env.APOLLO_API_KEY;
  if (o.enrich && !apiKey) enrichErrors.push("APOLLO_API_KEY not set — enrichment skipped");

  for (const a of accounts) {
    const credits = grant.get(a);
    if (!credits) {
      if (!a.contacts.some((c) => c.email)) a.notes.push("No credits left this week — enrich next run");
      continue;
    }
    creditsPlanned += credits;
    if (!o.enrich || !apiKey) { a.notes.push(`Apollo: ${credits} credit(s) reserved`); continue; }
    try {
      const r = await enrichWithApollo(a, credits, cfg, apiKey, fetchFn);
      a.creditsUsed = r.creditsSpent;
      creditsSpent += r.creditsSpent;
      if (r.contactsAdded) a.enrichmentStage = a.enrichmentStage === "Needs audit" ? "Needs audit" : "Enriched";
      if (r.error) enrichErrors.push(`${a.brand}: ${r.error}`);
    } catch (e) {
      enrichErrors.push(`${a.brand}: ${(e as Error).message}`);
    }
  }

  // CRM push
  let push: RunStats["push"];
  if (o.push) {
    const creds: ZohoCreds = {
      clientId: o.env.ZOHO_CLIENT_ID ?? "", clientSecret: o.env.ZOHO_CLIENT_SECRET ?? "",
      refreshToken: o.env.ZOHO_REFRESH_TOKEN ?? "", accountsDomain: o.env.ZOHO_ACCOUNTS_DOMAIN ?? "https://accounts.zoho.com",
    };
    if (!creds.clientId || !creds.clientSecret || !creds.refreshToken) {
      enrichErrors.push("Zoho credentials not set — CRM push skipped");
    } else {
      const token = await zohoToken(creds, fetchFn);
      const r = await pushToZoho(accounts, cfg.crm.module, o.env.ZOHO_API_DOMAIN ?? cfg.crm.apiDomain, token, fetchFn, o.today);
      push = { created: r.created, updated: r.updated, failed: r.failed.length };
      for (const f of r.failed) enrichErrors.push(`Zoho ${f.brand}: ${f.error}`);
    }
  }

  // Outputs
  const stats: RunStats = {
    week: o.week,
    mode: [o.enrich ? "enrich" : "dry-run (no Apollo calls)", o.push ? "push" : "no CRM push", o.record ? "recorded" : "not recorded"].join(", "),
    sourcedByLane, qualified: accounts.length, rejected: rejects.length,
    budgets: budgets.map(({ country, available, usedThisWeek, usedAllTime, countryTotal }) => ({ country, available, usedThisWeek, usedAllTime, countryTotal })),
    creditsPlanned, creditsSpent, enrichErrors, push,
  };
  mkdirSync(o.outDir, { recursive: true });
  const files = {
    master: join(o.outDir, "master_list.csv"),
    rejected: join(o.outDir, "rejected.csv"),
    summary: join(o.outDir, "summary.md"),
  };
  writeCsv(files.master, MASTER_LIST_HEADER, masterListRows(accounts, o.week));
  writeCsv(files.rejected, ["Lane", "Brand", "Reason"], rejectionRows(rejects));
  writeFileSync(files.summary, summaryMarkdown(accounts, rejects, stats));

  if (o.record) recordHistory(accounts, o, creditsSpent > 0);
  return { accounts, rejects, stats, outFiles: Object.values(files) };
}

function recordHistory(accounts: Account[], o: RunOptions, spent: boolean): void {
  mkdirSync(o.historyDir, { recursive: true });
  const worked = join(o.historyDir, "worked_accounts.csv");
  if (!existsSync(worked)) appendFileSync(worked, "Week,Brand Name,Website,Source Tag\n");
  for (const a of accounts) {
    const cells = [o.week, a.brand, a.domain, a.tag].map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v));
    appendFileSync(worked, cells.join(",") + "\n");
  }
  if (!spent) return;
  const ledger = join(o.historyDir, "credit_ledger.csv");
  if (!existsSync(ledger)) appendFileSync(ledger, "week,country,lane,credits\n");
  const sums = new Map<string, number>();
  for (const a of accounts) if (a.creditsUsed) sums.set(`${a.country},${a.lane}`, (sums.get(`${a.country},${a.lane}`) ?? 0) + a.creditsUsed);
  for (const [k, n] of sums) appendFileSync(ledger, `${o.week},${k},${n}\n`);
}
