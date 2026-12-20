/**
 * Apollo credit budget (OB System.MD): 2.5k credits — 500 misc, 1k US, 1k UK —
 * batched across lead sources to ~250 a week per country.
 * Credits are spent only on contact reveals; contacts that already have an email cost 0.
 */
import type { Account, Config, LaneId } from "./types.ts";

export interface LedgerRow { week: string; country: string; lane: string; credits: number }

export interface CountryBudget {
  country: string;
  weeklyCap: number;
  usedThisWeek: number;
  usedAllTime: number;
  countryTotal: number;
  available: number;
}

export function countryBudget(country: string, week: string, ledger: LedgerRow[], cfg: Config): CountryBudget {
  const usedThisWeek = ledger.filter((r) => r.country === country && r.week === week).reduce((s, r) => s + r.credits, 0);
  const usedAllTime = ledger.filter((r) => r.country === country).reduce((s, r) => s + r.credits, 0);
  const countryTotal = cfg.budget.apolloCreditsPerCountry[country] ?? 0;
  const available = Math.max(0, Math.min(cfg.budget.weeklyCreditsPerCountry - usedThisWeek, countryTotal - usedAllTime));
  return { country, weeklyCap: cfg.budget.weeklyCreditsPerCountry, usedThisWeek, usedAllTime, countryTotal, available };
}

export function creditsNeeded(a: Account, cfg: Config): number {
  const haveEmail = a.contacts.filter((c) => c.email).length;
  return Math.max(0, cfg.enrichment.contactsPerAccount - haveEmail);
}

/**
 * Splits each country's available credits across lanes by creditShare, best score first.
 * Credits a lane can't use flow to the other lanes. Returns accounts that get enriched.
 */
export function allocate(accounts: Account[], budgets: CountryBudget[], cfg: Config): Map<Account, number> {
  const grant = new Map<Account, number>();
  const lanes = (Object.keys(cfg.lanes) as LaneId[]).filter((l) => cfg.lanes[l].enabled);
  for (const b of budgets) {
    let pool = b.available;
    const queue = (lane: LaneId) => accounts
      .filter((a) => a.country === b.country && a.lane === lane && creditsNeeded(a, cfg) > 0)
      .sort((x, y) => y.score - x.score);
    // Pass 1: each lane up to its share.
    const shareTotal = lanes.reduce((s, l) => s + cfg.lanes[l].creditShare, 0) || 1;
    for (const lane of lanes) {
      let laneCap = Math.floor((b.available * cfg.lanes[lane].creditShare) / shareTotal);
      for (const a of queue(lane)) {
        const need = creditsNeeded(a, cfg);
        if (need > laneCap || need > pool) continue;
        grant.set(a, need); laneCap -= need; pool -= need;
      }
    }
    // Pass 2: leftover credits go to the best remaining accounts in any lane.
    const rest = accounts
      .filter((a) => a.country === b.country && !grant.has(a) && creditsNeeded(a, cfg) > 0)
      .sort((x, y) => y.score - x.score);
    for (const a of rest) {
      const need = creditsNeeded(a, cfg);
      if (need <= pool) { grant.set(a, need); pool -= need; }
    }
  }
  return grant;
}
