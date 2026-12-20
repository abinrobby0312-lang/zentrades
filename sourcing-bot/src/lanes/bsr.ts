/**
 * Lane 2 — "BSR 50": brands ranked just outside the top 50 (default BSR 51–150) in the six
 * target categories. Big enough to have real sales, small enough to still need help.
 * Input: Helium 10 Black Box / Xray exports saved as bsr*.csv (bsr_us.csv, bsr_uk.csv).
 */
import { pick } from "../csv.ts";
import { parseIntSafe, parseRevenue } from "../normalize.ts";
import type { Account, Config, Rejection } from "../types.ts";
import { baseFromRow, collapseByBrand, loadLaneFiles } from "./common.ts";

export function annualFromHelium(row: Record<string, string>): number | null {
  const monthly = parseRevenue(pick(row, "Parent Level Revenue", "ASIN Revenue", "Revenue"));
  return monthly === null ? null : monthly * 12;
}

export function sourceBSR(dir: string, cfg: Config, rejects: Rejection[]): Account[] {
  const { bsrMin, bsrMax } = cfg.lanes.BSR;
  const out: Account[] = [];
  for (const input of loadLaneFiles(dir, "bsr")) {
    for (const row of input.rows) {
      const a = baseFromRow(row, "BSR", cfg, input.fileCountry);
      const rank = parseIntSafe(pick(row, "BSR")) ?? parseIntSafe(pick(row, "Subcategory BSR"));
      if (rank === null || rank < bsrMin || rank > bsrMax) {
        rejects.push({ lane: "BSR", brand: a.brand, reason: `BSR ${rank ?? "missing"} outside ${bsrMin}-${bsrMax}` });
        continue;
      }
      const seller = pick(row, "Seller", "Fulfillment");
      if (/^amazon$/i.test(seller)) {
        rejects.push({ lane: "BSR", brand: a.brand, reason: "Sold by Amazon (1P), not a seller brand" });
        continue;
      }
      a.bsr = rank;
      if (a.revenueUsd === null) {
        a.revenueUsd = annualFromHelium(row);
        if (a.revenueUsd !== null) a.revenueLabel = `~$${Math.round(a.revenueUsd / 1e5) / 10}M/yr (Helium 10 est.)`;
      }
      a.amazonPresence = "Y";
      a.notes.push(`BSR #${rank} ${a.category || pick(row, "Category")}, ASIN ${a.referenceAsin}`);
      const reviews = parseIntSafe(pick(row, "Review Count"));
      if (reviews !== null && reviews < 300) a.notes.push(`Only ${reviews} reviews on hero ASIN`);
      out.push(a);
    }
  }
  return collapseByBrand(out);
}
