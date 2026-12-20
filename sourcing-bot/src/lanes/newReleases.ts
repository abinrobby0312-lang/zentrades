/**
 * Lane 3 — "New releases": mid-performing new launches in the six target categories.
 * "Mid-performing" = listing younger than maxListingAgeMonths with monthly unit sales inside
 * [minMonthlySales, maxMonthlySales] — selling, but not yet breaking out.
 * Input: Helium 10 New Releases / Black Box exports saved as new_releases*.csv.
 */
import { pick } from "../csv.ts";
import { parseIntSafe } from "../normalize.ts";
import type { Account, Config, Rejection } from "../types.ts";
import { baseFromRow, collapseByBrand, loadLaneFiles } from "./common.ts";
import { annualFromHelium } from "./bsr.ts";

export function sourceNewReleases(dir: string, cfg: Config, rejects: Rejection[]): Account[] {
  const lane = cfg.lanes.NEW_RELEASES;
  const out: Account[] = [];
  for (const input of loadLaneFiles(dir, "new_releases")) {
    for (const row of input.rows) {
      const a = baseFromRow(row, "NEW_RELEASES", cfg, input.fileCountry);
      const age = parseIntSafe(pick(row, "Listing Age (Months)", "Listing Age"));
      const sales = parseIntSafe(pick(row, "ASIN Sales", "Parent Level Sales", "Monthly Sales"));
      if (age === null || age > lane.maxListingAgeMonths) {
        rejects.push({ lane: "NEW_RELEASES", brand: a.brand, reason: `Listing age ${age ?? "missing"} > ${lane.maxListingAgeMonths} months` });
        continue;
      }
      if (sales === null || sales < lane.minMonthlySales || sales > lane.maxMonthlySales) {
        rejects.push({ lane: "NEW_RELEASES", brand: a.brand, reason: `Monthly sales ${sales ?? "missing"} not mid-performing` });
        continue;
      }
      if (a.revenueUsd === null) {
        a.revenueUsd = annualFromHelium(row);
        if (a.revenueUsd !== null) a.revenueLabel = `~$${Math.round(a.revenueUsd / 1e5) / 10}M/yr (Helium 10 est.)`;
      }
      a.amazonPresence = "Y";
      a.notes.push(`New release (${age} mo), ~${sales} units/mo, ASIN ${a.referenceAsin}`);
      out.push(a);
    }
  }
  return collapseByBrand(out);
}
