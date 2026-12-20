/**
 * Fixed 100-point model (Sequential Workflow: "Score & Route").
 * The original weights were not in the docs; this split is a documented ASSUMPTION:
 *   Fit 40  — country 10, category 10, revenue 15 (sweet spot $3M–$50M), team size 5
 *   Gap 30  — on Amazon: missing A+ 8, video 6, Brand Store 8, Sponsored Ads 8
 *             not on Amazon yet: 15 (marketplace-launch opportunity)
 *   Intent 30 — proven signals (see lanes/highIntent.ts)
 * Tier 1 >= tier1Min, Tier 2 >= tier2Min. Tier 1 and >= founderReviewMin -> founder review.
 */
import type { Account, Config } from "./types.ts";
import { signalScore } from "./lanes/highIntent.ts";

export function scoreAccount(a: Account, cfg: Config): void {
  let fit = 0;
  if (cfg.countries.includes(a.country)) fit += 10;
  if (a.category) fit += 10;
  if (a.revenueUsd !== null) fit += a.revenueUsd >= 3e6 && a.revenueUsd <= 50e6 ? 15 : 10;
  else fit += 5;
  if (a.employees !== null && a.employees >= cfg.icp.employees.min && a.employees <= cfg.icp.employees.max) fit += 5;

  let gap = 0;
  if (a.amazonPresence === "N") gap = 15;
  else {
    if (a.aPlusContent === "N") gap += 8;
    if (a.productVideo === "N") gap += 6;
    if (a.brandStore === "N") gap += 8;
    if (a.sponsoredAds === "N") gap += 8;
  }

  a.score = fit + gap + signalScore(a.signals);
  a.tier = a.score >= cfg.scoring.tier1Min ? "Tier 1" : a.score >= cfg.scoring.tier2Min ? "Tier 2" : "Tier 3";
  a.founderReview = a.tier === "Tier 1" && a.score >= cfg.scoring.founderReviewMin;

  const missing = (["aPlusContent", "productVideo", "brandStore", "sponsoredAds"] as const).filter((f) => !a[f]);
  a.enrichmentStage = a.amazonPresence === "Y" && missing.length > 0 ? "Needs audit" : "Audited";
  if (a.enrichmentStage === "Needs audit") a.notes.push(`Audit pending: ${missing.join(", ")}`);
}
