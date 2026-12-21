import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserSource, Config, FetchFn, Lead, Review, Trade } from "./types.ts";
import { normDomain } from "./normalize.ts";
import { MapsBlockedError } from "./types.ts";
import { leadFromMaps, leadFromCard, reviewsFromRaw, ownerReplyPersonas, reviewSignals } from "./sources/maps.ts";
import { toCsv } from "./csv.ts";
import { applyIntent } from "./sources/intent.ts";
import { scanWebsite } from "./sources/website.ts";
import { bbbLookup } from "./sources/bbb.ts";
import { prequalify, qualify } from "./qualify.ts";
import { scoreLead, SCORING_RULES } from "./score.ts";
import { ReadOnlyHubSpot, checkDropdowns, dedupeAgainstHubSpot } from "./hubspot.ts";
import { COMPANY_COLUMNS, PERSONA_COLUMNS, companyRow, personaRows, fieldValuesSheet, DROPDOWNS } from "./build.ts";
import { loadMaster, writeMaster, pickMetros, markMetrosUsed, MASTER_HEADER } from "./master.ts";
import { writeXlsx, type Sheet } from "./xlsx.ts";

export interface RunOptions {
  today: string;               // YYYY-MM-DD
  mix: Record<Trade, number>;
  mixLabel: string;
  dataDir: string;             // master reference + metro state
  outRoot: string;             // out/<date>/...
  env: Record<string, string | undefined>;
  fetchFn: FetchFn;
  /** Chromium session: Google Maps in the browser, rendered site scans, BBB through the browser. The only lead source. */
  browser: BrowserSource | null;
  useBbb: boolean;
  skipHubSpot: boolean;        // test-only: output is marked NOT DEDUPED and master is not written
  /** HubSpot check off (no token): a real run, shared with the team, but leads are not compared with HubSpot. */
  noHubSpot?: boolean;
  metrosPerRound: number;
  maxRounds: number;
  log: (m: string) => void;
  /** Domains teammates already delivered/rejected/voided (from the team app). Skipped like the master reference. */
  teamSkip?: Set<string>;
  /** Pause between HubSpot searches (CLI: 250 ms, to stay under the search rate limit). */
  hubspotPauseMs?: number;
}

export interface RunResult { ok: boolean; message: string; files: string[]; summary: string; leads: Lead[] }

const TRADES: Trade[] = ["Electrical", "Plumbing", "HVAC"];

export async function run(cfg: Config, o: RunOptions): Promise<RunResult> {
  const fail = (message: string): RunResult => ({ ok: false, message, files: [], summary: message, leads: [] });

  // Expiry (skill: rules apply until 31 Dec 2026).
  if (o.today > cfg.rulesExpire) return fail(`Rules expired on ${cfg.rulesExpire}. Update config/zt.config.json with the new rules, then re-run.`);

  // Step 0 preflight: never run a partial batch without the HubSpot check.
  const hsToken = o.env.HUBSPOT_TOKEN;
  const br = o.browser;
  if (!br) return fail("Chromium is not running, so there is no lead source. See README → Setup (npm install, Chrome or Edge).");
  let hs: ReadOnlyHubSpot | null = null;
  let dropdownChanges: string[] = [];
  if (!o.skipHubSpot && !o.noHubSpot) {
    if (!hsToken) return fail("HUBSPOT_TOKEN is not set. Add a read-only private-app token to .env, or set ZT_HUBSPOT=off to run without the HubSpot check.");
    hs = new ReadOnlyHubSpot(cfg, hsToken, o.fetchFn);
    hs.pauseMs = o.hubspotPauseMs ?? 0;
    try {
      dropdownChanges = await checkDropdowns(hs); // step 0b, also proves the token works
    } catch (e) {
      return fail(`HubSpot preflight failed: ${(e as Error).message}. Check the token and its read scopes.`);
    }
  }

  const master = loadMaster(join(o.dataDir, "zt_master_reference.csv"), o.outRoot);
  const statePath = join(o.dataDir, "metro_state.json");
  const all: Lead[] = [];
  const seen = new Set<string>();
  const funnel = { raw: 0, dupes: 0, masterSkips: 0, teamSkips: 0, rejected: 0, noDm: 0, void: 0, cardRejects: 0 };
  const teamSkip = o.teamSkip ?? new Set<string>();
  const usedMetros: [string, string][] = [];
  let mapsBlocked = false;
  const sourceNotes: string[] = [];
  const getter = br.renderGet;
  const bbbFetch = br.fetch;
  const onBlocked = (e: unknown): boolean => {
    if (!(e instanceof MapsBlockedError)) return false;
    if (!mapsBlocked) {
      mapsBlocked = true;
      const msg = "Google Maps showed a human check; Maps browsing stopped for this run (not bypassed). Re-run later or with --headed";
      sourceNotes.push(msg);
      o.log(`! ${msg}`);
    }
    return true;
  };

  // Progress for the Lead Bot page: one "PROGRESS n% · ..." line per Maps search and per lead checked.
  // The bar moves with the work done in each round, and jumps ahead as leads qualify.
  const qualifiedSoFar = () => all.filter((l) => l.status === "New").length;
  const progress = (round: number, roundFrac: number, text: string, extraQualified = 0) => {
    const found = qualifiedSoFar() + extraQualified;
    const pct = Math.min(99, Math.round(100 * Math.max(found / cfg.target, (round + roundFrac) / o.maxRounds)));
    o.log(`PROGRESS ${pct}% · ${found}/${cfg.target} leads · round ${round + 1}: ${text}`);
  };

  for (let round = 0; round < o.maxRounds; round++) {
    const metros = pickMetros(cfg, statePath, o.metrosPerRound * (round + 1)).slice(o.metrosPerRound * round);
    if (!metros.length) break;
    usedMetros.push(...metros);
    const fresh: Lead[] = [];
    const searchesThisRound = metros.length * TRADES.reduce((n, t) => n + cfg.searchTerms[t].length, 0);
    let searchesDone = 0;

    // Step 1-2: pull raw leads, dedupe by domain.
    for (const [city, st] of metros) {
      for (const trade of TRADES) {
        for (const term of cfg.searchTerms[trade]) {
          const metro = `${city}, ${st}`;
          progress(round, 0.5 * (searchesDone++ / searchesThisRound), `searching Maps for ${trade} in ${metro} (${searchesDone}/${searchesThisRound})`);
          const admit = (l: Lead): void => {
            const key = l.domain || `${l.name}|${l.phone}`;
            if (seen.has(key)) { funnel.dupes++; return; }
            seen.add(key);
            if (l.domain && master.skip.has(l.domain)) { funnel.masterSkips++; return; }
            if (l.domain && teamSkip.has(l.domain)) { funnel.teamSkips++; return; }
            if (l.domain && master.backlog.has(l.domain)) l.notes.push("From backlog (confirmed not in HubSpot earlier)");
            fresh.push(l);
          };
          if (mapsBlocked) continue;
          try {
            for (const c of await br.search(term, city, st)) {
              funnel.raw++;
              // Cheap card-level dedupe before opening the place page.
              const d = normDomain(c.website);
              const key = d || `${c.name}|${c.phone}`;
              if (seen.has(key)) { funnel.dupes++; continue; }
              if (d && master.skip.has(d)) { seen.add(key); funnel.masterSkips++; continue; }
              if (d && teamSkip.has(d)) { seen.add(key); funnel.teamSkips++; continue; }
              // Obvious rejects (no website, franchise, excluded trade) are decided from the card: no page visit.
              const quick = leadFromCard(c, city, st);
              const why = prequalify(quick, cfg);
              if (why && why !== "Outside US/Canada") { quick.status = "Rejected"; quick.reason = why; admit(quick); funnel.cardRejects++; continue; }
              const p = await br.place(c.url);
              if (!p) continue;
              if (!p.website) p.website = c.website;
              if (p.reviewCount === null) p.reviewCount = c.reviewCount;
              admit(leadFromMaps(p, metro));
            }
          } catch (e) {
            if (!onBlocked(e)) o.log(`! ${term} ${city}: ${(e as Error).message}`);
          }
        }
      }
      o.log(`${city}, ${st}: ${fresh.length} candidates so far this round`);
    }

    // Step 3-4: qualify (cheap first), then enrich with linked facts only.
    let checked = 0;
    for (const l of fresh) {
      checked++;
      if (l.status === "Rejected") continue;
      progress(round, 0.5 + 0.5 * (checked / Math.max(1, fresh.length)), `checking ${l.name} (${checked}/${fresh.length})`,
        fresh.filter((x) => x.status === "New" && x.score > 0).length);
      const pre = prequalify(l, cfg);
      if (pre) { l.status = "Rejected"; l.reason = pre; continue; }
      let revs: Review[] = [];
      if (l.mapsUrl && !mapsBlocked) {
        try { revs = reviewsFromRaw(await br.reviews(l.mapsUrl), new Date(o.today)); }
        catch (e) { if (!onBlocked(e)) o.log(`! reviews ${l.name}: ${(e as Error).message}`); }
      }
      applyIntent(l, revs, new Date(o.today), cfg);
      await scanWebsite(l, cfg, o.fetchFn, getter);
      reviewSignals(l);
      ownerReplyPersonas(l, cfg);
      const why = qualify(l, cfg);
      if (why) { l.status = "Rejected"; l.reason = why; continue; }
      if (o.useBbb) await bbbLookup(l, cfg, bbbFetch);
      // Hard rule: an account is delivered only with a named decision-maker (owner, president, GM, ...).
      if (!l.personas.length) { l.status = "Rejected"; l.reason = NO_DM; continue; }
      scoreLead(l);
    }
    funnel.rejected += fresh.filter((l) => l.status === "Rejected").length;
    funnel.noDm += fresh.filter((l) => l.status === "Rejected" && l.reason === NO_DM).length;

    // Step 5: HubSpot, read-only, four layers.
    if (hs) await dedupeAgainstHubSpot(fresh.filter((l) => l.status === "New"), hs);
    funnel.void += fresh.filter((l) => l.status === "Void").length;
    all.push(...fresh);

    const newCount = all.filter((l) => l.status === "New").length;
    o.log(`Round ${round + 1}: ${newCount} new qualified leads`);
    if (newCount >= cfg.target) break; // step 6: else pull more metros
  }

  // Step 7: select by trade mix, highest score first (ties: more recent reviews).
  const byScore = (a: Lead, b: Lead) => b.score - a.score || b.recentReviews - a.recentReviews;
  const pool = all.filter((l) => l.status === "New").sort(byScore);
  const chosen: Lead[] = [];
  const shortNotes: string[] = [];
  for (const t of TRADES) {
    const got = pool.filter((l) => l.mainTrade === t && !chosen.includes(l)).slice(0, o.mix[t]);
    chosen.push(...got);
    if (got.length < o.mix[t]) shortNotes.push(`${t} short by ${o.mix[t] - got.length}`);
  }
  const fill = pool.filter((l) => !chosen.includes(l)).slice(0, cfg.target - chosen.length);
  if (fill.length && shortNotes.length) shortNotes.push(`filled ${fill.length} with the next best leads from other trades`);
  chosen.push(...fill);
  chosen.sort(byScore);
  for (const l of pool) if (!chosen.includes(l)) { l.status = o.skipHubSpot ? "Spare" : "Backlog"; l.reason = "Qualified, not needed this run"; }

  // Step 8: build files.
  const outDir = join(o.outRoot, o.today);
  mkdirSync(outDir, { recursive: true });
  const companyRows = chosen.map((l) => companyRow(l, o.today));
  const personaAll: string[][] = [];
  let repeated = 0;
  const dmCoverage = { zero: 0, one: 0, twoPlus: 0 };
  for (const l of chosen) {
    const pr = personaRows(l);
    personaAll.push(...pr.rows);
    repeated += pr.repeated;
    const n = pr.rows.length;
    if (n === 0) dmCoverage.zero++; else if (n === 1) dmCoverage.one++; else dmCoverage.twoPlus++;
  }

  const masterPath = join(o.dataDir, "zt_master_reference.csv");
  const addedToMaster = o.skipHubSpot ? 0 : writeMaster(masterPath, master, all, o.today);
  if (!o.skipHubSpot) markMetrosUsed(statePath, usedMetros);
  const masterNow = loadMaster(masterPath, o.outRoot).rows;

  const lists = Object.entries({ ...DROPDOWNS.companies });
  const listSheet: string[][] = [lists.map(([k]) => k)];
  const longest = Math.max(...lists.map(([, v]) => v.length));
  for (let i = 0; i < longest; i++) listSheet.push(lists.map(([, v]) => (v as readonly string[])[i] ?? ""));
  const colOf = (h: string) => COMPANY_COLUMNS.indexOf(h);
  const ref = (i: number, n: number) => `Lists!$${String.fromCharCode(65 + i)}$2:$${String.fromCharCode(65 + i)}$${n + 1}`;
  const validations = [
    { col: colOf("Industry they are from?"), listRef: ref(0, lists[0][1].length) },
    { col: colOf("Employee Size"), listRef: ref(1, lists[1][1].length) },
    { col: colOf("Using competitor's product"), listRef: ref(2, lists[2][1].length) },
    { col: colOf("Using Accounting Software"), listRef: ref(3, lists[3][1].length) },
    { col: colOf("Lead Source"), listRef: ref(4, lists[4][1].length) },
    { col: colOf("Lead Status"), listRef: ref(5, lists[5][1].length) },
  ];
  const tag = o.skipHubSpot ? "_NOT_DEDUPED" : "";
  const files = {
    xlsx: join(outDir, `ZT_leads_${o.today}${tag}.xlsx`),
    companies: join(outDir, `ZT_leads_${o.today}${tag}_import.csv`),
    contacts: join(outDir, `ZT_contacts_${o.today}${tag}_import.csv`),
    rejects: join(outDir, `ZT_rejects_${o.today}.csv`),
    summary: join(outDir, `summary.txt`),
  };
  const sheets: Sheet[] = [
    { name: "Import Ready", rows: [COMPANY_COLUMNS, ...companyRows], validations },
    { name: "Personas", rows: [PERSONA_COLUMNS, ...personaAll] },
    { name: "Field Values", rows: fieldValuesSheet() },
    { name: "Scoring Rules", rows: SCORING_RULES },
    { name: "Master Reference", rows: [MASTER_HEADER, ...masterNow] },
    { name: "Lists", rows: listSheet },
  ];
  writeXlsx(files.xlsx, sheets);
  writeFileSync(files.companies, toCsv(COMPANY_COLUMNS, companyRows));
  writeFileSync(files.contacts, toCsv(PERSONA_COLUMNS, personaAll));
  writeFileSync(files.rejects, toCsv(["Company", "Domain", "City", "State", "Status", "Reason"],
    all.filter((l) => l.status !== "New").map((l) => [l.name, l.domain, l.city, l.state, l.status, l.reason])));

  // Step 9: checks before sending.
  const problems = preSendChecks(chosen, companyRows, personaAll, master.skip, cfg.target);
  const split = TRADES.map((t) => `${t} ${chosen.filter((l) => l.mainTrade === t).length}`).join(" / ");
  const summary = [
    `ZT leads ${o.today}${o.skipHubSpot ? " — NOT DEDUPED AGAINST HUBSPOT (test run, do not import)" : o.noHubSpot ? " — HubSpot check OFF: not compared with HubSpot, check for existing records before importing" : ""}`,
    `Lead source: Google Maps in Chromium (no paid APIs)${sourceNotes.length ? ` (${sourceNotes.join("; ")})` : ""}`,
    `Trade priority: ${o.mixLabel} (${TRADES.map((t) => o.mix[t]).join(" / ")})`,
    `Funnel: ${funnel.raw} raw → ${funnel.raw - funnel.dupes - funnel.masterSkips - funnel.teamSkips} unique new domains → ${funnel.rejected} rejected (${funnel.noDm} with no named decision-maker) → ${funnel.void} void (in HubSpot) → ${pool.length} qualified new → ${chosen.length} delivered`,
    `Split delivered: ${split}${shortNotes.length ? ` (${shortNotes.join("; ")})` : ""}`,
    ...(o.teamSkip ? [`Team: ${funnel.teamSkips} shops skipped because a teammate already sourced them (${teamSkip.size} on the team list)`] : []),
    `Page visits saved: ${funnel.cardRejects} leads rejected from the Maps result card alone`,
    `Decision-makers: ${dmCoverage.zero} accounts with 0, ${dmCoverage.one} with 1, ${dmCoverage.twoPlus} with 2+; ${repeated} contact rows use the repeated company email/phone`,
    `Master reference: ${addedToMaster} domains added`,
    hs ? (dropdownChanges.length ? `HubSpot dropdown changes: ${dropdownChanges.join("; ")}` : "HubSpot dropdowns: unchanged") : "HubSpot dropdowns: not checked",
    problems.length ? `CHECK FAILED: ${problems.join("; ")}` : "Pre-send checks: passed",
    hs ? `HubSpot API calls: ${hs.calls} (read-only)` : "HubSpot: not used (check off)",
  ].join("\n");
  writeFileSync(files.summary, summary + "\n");
  return { ok: problems.length === 0, message: summary, files: Object.values(files), summary, leads: all };
}

export const NO_DM = "No named decision-maker";

export function preSendChecks(chosen: Lead[], companyRows: string[][], personas: string[][], skip: Set<string>, target: number): string[] {
  const p: string[] = [];
  if (chosen.length < target) p.push(`${chosen.length} rows, short of ${target}`);
  const noDm = chosen.filter((l) => !l.personas.length).map((l) => l.domain);
  if (noDm.length) p.push(`accounts without a named decision-maker: ${noDm.join(", ")}`);
  const doms = chosen.map((l) => l.domain);
  if (new Set(doms).size !== doms.length) p.push("duplicate domains in delivery");
  const leaked = doms.filter((d) => skip.has(d));
  if (leaked.length) p.push(`domains already in master/earlier runs: ${leaked.join(", ")}`);
  const allowed: [string, readonly string[]][] = [
    ["Industry they are from?", DROPDOWNS.companies.industry_they_are_from_],
    ["Employee Size", DROPDOWNS.companies.employees],
    ["Lead Source", DROPDOWNS.companies.lead_source],
    ["Lead Status", DROPDOWNS.companies.hs_lead_status],
  ];
  for (const [col, vals] of allowed) {
    const i = COMPANY_COLUMNS.indexOf(col);
    const bad = companyRows.filter((r) => !vals.includes(r[i]));
    if (bad.length) p.push(`${bad.length} rows with an invalid "${col}" value`);
  }
  for (const col of ["Using competitor's product", "Using Accounting Software"]) {
    const i = COMPANY_COLUMNS.indexOf(col);
    const vals = col.startsWith("Using comp") ? DROPDOWNS.companies.using_competitor_s_product : DROPDOWNS.companies.using_accounting_software;
    if (companyRows.some((r) => r[i] && !(vals as readonly string[]).includes(r[i]))) p.push(`invalid "${col}" value`);
  }
  const ei = PERSONA_COLUMNS.indexOf("Email"), pi = PERSONA_COLUMNS.indexOf("Phone Number");
  if (personas.some((r) => !r[ei])) p.push("contact row without email");
  if (personas.some((r) => !r[pi])) p.push("contact row without phone");
  return p;
}
