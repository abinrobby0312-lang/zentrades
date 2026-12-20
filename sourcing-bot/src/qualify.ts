/** ICP gate (Sequential Workflow: "Qualify — agencies and resellers get dropped here"). */
import type { Account, Config, Rejection } from "./types.ts";
import { brandKey } from "./normalize.ts";

export function qualify(accounts: Account[], cfg: Config, rejects: Rejection[]): Account[] {
  const { icp } = cfg;
  const excludedBrands = new Set(icp.excludeBrands.map(brandKey));
  return accounts.filter((a) => {
    const reject = (reason: string) => { rejects.push({ lane: a.lane, brand: a.brand || a.domain, reason }); return false; };
    if (!a.brand && !a.domain) return reject("No brand name or website");
    if (!cfg.countries.includes(a.country)) return reject(`Country '${a.country || "unknown"}' not in ${cfg.countries.join("/")}`);
    if (!a.category) return reject("Category not in the six target categories");
    if (excludedBrands.has(brandKey(a.brand))) return reject("Excluded brand (enterprise / Amazon 1P)");
    const hay = `${a.brand} ${a.notes.join(" ")}`.toLowerCase();
    const kw = icp.excludeCompanyKeywords.find((k) => hay.includes(k));
    if (kw) return reject(`Looks like a '${kw}', not a brand`);
    if (a.revenueUsd !== null && a.revenueUsd < icp.revenueUsd.min) return reject(`Revenue ${a.revenueLabel} below $${icp.revenueUsd.min / 1e6}M`);
    if (a.revenueUsd !== null && a.revenueUsd > icp.revenueUsd.max) return reject(`Revenue ${a.revenueLabel} above $${icp.revenueUsd.max / 1e6}M (enterprise)`);
    if (a.employees !== null && a.employees > icp.employees.max) return reject(`${a.employees} employees > ${icp.employees.max}`);
    if (a.employees !== null && a.employees < icp.employees.min) return reject(`${a.employees} employees < ${icp.employees.min}`);
    if (a.revenueUsd === null) a.notes.push("Revenue unknown — confirm before outreach");
    return true;
  });
}
