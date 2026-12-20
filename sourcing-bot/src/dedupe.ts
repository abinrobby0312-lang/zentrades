/**
 * Dedupe rules from OB System.MD:
 *  - never repeat accounts we've already taken up, unless they have strong new triggers;
 *  - unsubscribed / bounced addresses are suppressed before anything else touches them;
 *  - a brand found by more than one lane is kept once.
 */
import type { Account, Config, LaneId, Rejection } from "./types.ts";
import { brandKey, domainOf } from "./normalize.ts";
import { pick } from "./csv.ts";
import { signalScore } from "./lanes/highIntent.ts";

export interface History {
  domains: Set<string>;
  brands: Set<string>;
  suppressedEmails: Set<string>;
  suppressedDomains: Set<string>;
}

export function buildHistory(worked: Record<string, string>[], suppression: Record<string, string>[]): History {
  const h: History = { domains: new Set(), brands: new Set(), suppressedEmails: new Set(), suppressedDomains: new Set() };
  for (const r of worked) {
    const d = domainOf(pick(r, "Website", "Company Domain Name", "domain", "Domain"));
    const b = brandKey(pick(r, "Brand Name", "Brand", "Company Name", "Account Name", "Company"));
    if (d) h.domains.add(d);
    if (b) h.brands.add(b);
  }
  for (const r of suppression) {
    const e = pick(r, "Email", "Mail", "Email Address").toLowerCase();
    const d = domainOf(pick(r, "Domain", "Website"));
    if (e) h.suppressedEmails.add(e);
    if (d) h.suppressedDomains.add(d);
  }
  return h;
}

const LANE_PRIORITY: LaneId[] = ["HIGH_INTENT", "BSR", "NEW_RELEASES", "D2C"];

export function dedupeAcrossLanes(accounts: Account[]): Account[] {
  const byKey = new Map<string, Account>();
  const sorted = [...accounts].sort((x, y) => LANE_PRIORITY.indexOf(x.lane) - LANE_PRIORITY.indexOf(y.lane));
  for (const a of sorted) {
    const keys = [a.domain && `d:${a.domain}`, a.brand && `b:${brandKey(a.brand)}`].filter(Boolean) as string[];
    const existing = keys.map((k) => byKey.get(k)).find(Boolean);
    if (!existing) { keys.forEach((k) => byKey.set(k, a)); continue; }
    existing.notes.push(`Also found via ${a.tag}`);
    existing.signals.push(...a.signals);
    existing.contacts.push(...a.contacts);
    for (const f of ["website", "domain", "companyLinkedIn", "referenceAsin", "subCategory", "revenueLabel"] as const) {
      if (!existing[f] && a[f]) existing[f] = a[f];
    }
    if (existing.revenueUsd === null) existing.revenueUsd = a.revenueUsd;
    if (existing.employees === null) existing.employees = a.employees;
    if (existing.bsr === null) existing.bsr = a.bsr;
    for (const f of ["amazonPresence", "aPlusContent", "productVideo", "brandStore", "sponsoredAds"] as const) {
      if (!existing[f] && a[f]) existing[f] = a[f];
    }
    keys.forEach((k) => byKey.set(k, existing));
  }
  return [...new Set(byKey.values())];
}

export function applyHistory(accounts: Account[], h: History, cfg: Config, rejects: Rejection[]): Account[] {
  return accounts.filter((a) => {
    if (a.domain && h.suppressedDomains.has(a.domain)) {
      rejects.push({ lane: a.lane, brand: a.brand, reason: "Domain is on the do-not-contact list" });
      return false;
    }
    const before = a.contacts.length;
    a.contacts = a.contacts.filter((c) => !c.email || !h.suppressedEmails.has(c.email.toLowerCase()));
    if (a.contacts.length < before) a.notes.push(`${before - a.contacts.length} unsubscribed contact(s) removed`);

    const seen = (a.domain && h.domains.has(a.domain)) || h.brands.has(brandKey(a.brand));
    if (!seen) return true;
    const s = signalScore(a.signals);
    if (s >= cfg.dedupe.reengageMinSignalScore) {
      a.suppression = "Re-engage";
      a.notes.push(`Worked before — re-engaging on new triggers (signal score ${s})`);
      return true;
    }
    rejects.push({ lane: a.lane, brand: a.brand, reason: "Already worked; no strong new trigger" });
    return false;
  });
}
