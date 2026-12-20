import type { Account, Rejection } from "./types.ts";

/** Exact column order of the MASTER LIST sheet in Drive, plus Score / Tier / Founder Review. */
export const MASTER_LIST_HEADER = [
  "Week", "Country", "Source Tag", "Brand Name", "First Name", "Last Name", "Title", "Email", "Phone",
  "Contact LinkedIn", "Company LinkedIn", "Website", "Annual Revenue", "# Employees", "Reference ASIN",
  "Amazon Presence", "A+ Content", "Product Video", "Brand Store", "Sponsored Ads", "Category",
  "Sub-category", "Trigger / Pain Notes", "Suppression Check", "Enrichment Stage", "Apollo Credits Used",
  "Pushed to CRM", "CRM Push Date", "Score", "Tier", "Founder Review",
];

/** One row per contact (the MASTER LIST convention); accounts without contacts get one row. */
export function masterListRows(accounts: Account[], week: string): (string | number)[][] {
  const rows: (string | number)[][] = [];
  for (const a of accounts) {
    const contacts = a.contacts.length ? a.contacts : [null];
    contacts.forEach((c, i) => {
      rows.push([
        week, a.country, a.tag, a.brand,
        c?.firstName ?? "", c?.lastName ?? "", c?.title ?? "", c?.email ?? "", c?.phone ?? "", c?.linkedIn ?? "",
        a.companyLinkedIn, a.website || (a.domain ? `https://${a.domain}` : ""), a.revenueLabel, a.employees ?? "",
        a.referenceAsin, a.amazonPresence, a.aPlusContent, a.productVideo, a.brandStore, a.sponsoredAds,
        a.category, a.subCategory, [...new Set(a.notes)].join("; "), a.suppression, a.enrichmentStage,
        i === 0 ? a.creditsUsed : 0, a.pushedToCrm ? "Y" : "N", a.crmPushDate,
        a.score, a.tier, a.founderReview ? "Y" : "",
      ]);
    });
  }
  return rows;
}

export function rejectionRows(rejects: Rejection[]): (string | number)[][] {
  return rejects.map((r) => [r.lane, r.brand, r.reason]);
}

export interface RunStats {
  week: string;
  mode: string;
  sourcedByLane: Record<string, number>;
  qualified: number;
  rejected: number;
  budgets: { country: string; available: number; usedThisWeek: number; usedAllTime: number; countryTotal: number }[];
  creditsPlanned: number;
  creditsSpent: number;
  enrichErrors: string[];
  push?: { created: number; updated: number; failed: number };
}

export function summaryMarkdown(accounts: Account[], rejects: Rejection[], s: RunStats): string {
  const byCountryLane = new Map<string, number>();
  for (const a of accounts) byCountryLane.set(`${a.country}|${a.tag}`, (byCountryLane.get(`${a.country}|${a.tag}`) ?? 0) + 1);
  const reasons = new Map<string, number>();
  for (const r of rejects) {
    const key = r.reason.replace(/\$?\b\d[\d,.]*[KMB]?\b/g, "#");
    reasons.set(key, (reasons.get(key) ?? 0) + 1);
  }
  const tiers = ["Tier 1", "Tier 2", "Tier 3"].map((t) => `${t}: ${accounts.filter((a) => a.tier === t).length}`).join(" · ");
  const review = accounts.filter((a) => a.founderReview);
  const needAudit = accounts.filter((a) => a.enrichmentStage === "Needs audit").length;
  const noEmail = accounts.filter((a) => !a.contacts.some((c) => c.email)).length;

  return [
    `# Seller Circle sourcing run — ${s.week}`,
    ``,
    `Mode: **${s.mode}**`,
    ``,
    `## Funnel`,
    `| Lane | Sourced |`, `|---|---|`,
    ...Object.entries(s.sourcedByLane).map(([l, n]) => `| ${l} | ${n} |`),
    ``,
    `Qualified and deduped: **${s.qualified}** · Rejected: **${s.rejected}** · ${tiers}`,
    ``,
    `| Country | Source Tag | Accounts |`, `|---|---|---|`,
    ...[...byCountryLane.entries()].sort().map(([k, n]) => { const [c, t] = k.split("|"); return `| ${c} | ${t} | ${n} |`; }),
    ``,
    `## Apollo credits`,
    `| Country | Available this run | Used this week | Used all time / total |`, `|---|---|---|---|`,
    ...s.budgets.map((b) => `| ${b.country} | ${b.available} | ${b.usedThisWeek} | ${b.usedAllTime} / ${b.countryTotal} |`),
    ``,
    `Planned: ${s.creditsPlanned} · Spent: ${s.creditsSpent}`,
    ...(s.enrichErrors.length ? [``, `Enrichment errors:`, ...s.enrichErrors.map((e) => `- ${e}`)] : []),
    ``,
    `## Needs a human`,
    `- Founder review (Tier 1, score ≥ threshold): ${review.length ? review.map((a) => `${a.brand} (${a.score})`).join(", ") : "none"}`,
    `- Amazon audit still pending (A+ / video / store / ads): ${needAudit}`,
    `- Accounts with no email yet: ${noEmail}`,
    ``,
    `## Top rejection reasons`,
    ...[...reasons.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([r, n]) => `- ${n} × ${r}`),
    ...(s.push ? [``, `## CRM push`, `Created ${s.push.created} · Updated ${s.push.updated} · Failed ${s.push.failed}`] : []),
    ``,
  ].join("\n");
}
