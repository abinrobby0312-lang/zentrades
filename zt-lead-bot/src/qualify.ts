/** ICP (skill: ICP + Geography). Every reject carries a reason. */
import type { Config, Lead, Trade } from "./types.ts";
import { has } from "./normalize.ts";

const TYPE_TRADE: Record<string, Trade> = { electrician: "Electrical", plumber: "Plumbing", hvac_contractor: "HVAC" };
const BAD_TYPES = ["roofing_contractor", "general_contractor", "locksmith", "moving_company", "painter", "hardware_store", "home_improvement_store"];

export function detectTrades(l: Lead, cfg: Config): void {
  const name = l.name.toLowerCase();
  const site = l.siteText.toLowerCase();
  const score: Record<Trade, number> = { Electrical: 0, Plumbing: 0, HVAC: 0 };
  for (const t of l.types) if (TYPE_TRADE[t]) score[TYPE_TRADE[t]] += 5;
  for (const trade of Object.keys(score) as Trade[]) {
    for (const k of cfg.tradeKeywords[trade]) {
      if (name.includes(k)) score[trade] += 10;
      if (site) score[trade] += Math.min(5, site.split(k).length - 1);
    }
  }
  const ranked = (Object.keys(score) as Trade[]).filter((t) => score[t] > 0).sort((a, b) => score[b] - score[a]);
  l.mainTrade = ranked[0] ?? null;
  l.trades = ranked.filter((t) => score[t] >= Math.max(8, score[ranked[0]] * 0.35));
}

export function detectWorkMix(l: Lead, cfg: Config): void {
  const t = l.siteText.toLowerCase();
  const res = (t.match(/residential|homeowner|your home|home services/g) ?? []).length;
  const com = (t.match(/commercial|industrial|business clients|property managers/g) ?? []).length;
  l.workMix = res && com ? (com > res * 3 ? "Commercial" : "Residential & Commercial") : res ? "Residential" : com ? "Commercial" : "Not stated";
  const keep = has(t, cfg.keepSignals);
  if (keep.length) l.notes.push(`Service signals: ${keep.slice(0, 6).join(", ")}`);
}

/** Cheap checks on the Maps record alone, before spending review/scan calls. */
export function prequalify(l: Lead, cfg: Config): string {
  if (!l.country) return "Outside US/Canada";
  if (l.state === "QC") return "Quebec is excluded";
  if (!l.domain) return "No website";
  const nameHit = has(l.name, cfg.excludeKeywords);
  const coreInName = (Object.values(cfg.tradeKeywords) as string[][]).flat().some((k) => l.name.toLowerCase().includes(k));
  if (nameHit.length && !coreInName) return `Excluded trade (${nameHit[0]})`;
  if (l.types[0] && BAD_TYPES.includes(l.types[0]) && !coreInName) return `Excluded trade (${l.types[0]})`;
  const fr = cfg.franchiseBrands.find((b) => l.name.toLowerCase().includes(b.toLowerCase()));
  if (fr) return `Franchise brand (${fr})`;
  return "";
}

/** Full ICP check once the site has been scanned. */
export function qualify(l: Lead, cfg: Config): string {
  const pre = prequalify(l, cfg);
  if (pre) return pre;
  if (l.notes.includes("FRENCH_ONLY")) return "French-only listing";
  detectTrades(l, cfg);
  if (!l.mainTrade) return "No plumbing, electrical or HVAC line found";
  detectWorkMix(l, cfg);
  if (l.workMix === "Commercial") return "Commercial/industrial-heavy";
  const rejectHits = has(l.siteText, cfg.rejectSignals);
  if (rejectHits.length >= 2 && l.workMix !== "Residential") return `Project/construction focus (${rejectHits.slice(0, 2).join(", ")})`;
  const exclSite = has(l.siteText.slice(0, 3000), cfg.excludeKeywords.filter((k) => ["solar", "roofing", "garage door", "fire protection"].includes(k)));
  if (exclSite.length && !l.trades.length) return `Excluded trade on site (${exclSite[0]})`;
  if (l.employees !== null && l.employees > 50) return `Stated ${l.employees} staff (> 50) — ${l.employeesSource}`;
  if (l.employees === null && (l.reviewCount ?? 0) > 800) l.notes.push("Large review base — confirm headcount under 50");
  if (l.trades.length > 1) l.notes.push(`Multi-trade: ${l.trades.join(" + ")}`);
  if (l.workMix === "Not stated") l.notes.push("Work mix not stated, confirm on call");
  return "";
}
