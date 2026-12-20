import { readdirSync, existsSync } from "node:fs";
import { join, basename } from "node:path";
import { readCsv, pick } from "../csv.ts";
import { domainOf, parseIntSafe, parseRevenue, yn, normalizeCountry, matchCategory, brandKey } from "../normalize.ts";
import type { Account, Config, LaneId } from "../types.ts";
import { blankAccount } from "../types.ts";

export interface LaneInput {
  file: string;
  rows: Record<string, string>[];
  /** Country implied by the filename suffix, e.g. bsr_uk.csv -> UK. */
  fileCountry: string;
}

/** All CSVs in `dir` whose name starts with `prefix` (bsr.csv, bsr_us.csv, bsr-uk.csv ...). */
export function loadLaneFiles(dir: string, prefix: string): LaneInput[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.toLowerCase().startsWith(prefix) && f.toLowerCase().endsWith(".csv"))
    .sort()
    .map((f) => {
      const m = basename(f, ".csv").toLowerCase().match(/[_-](us|uk)$/);
      return { file: f, rows: readCsv(join(dir, f)), fileCountry: m ? m[1].toUpperCase() : "" };
    });
}

/** Fills the fields every source shares (company identity, firmographics, Amazon audit). */
export function baseFromRow(
  row: Record<string, string>, lane: LaneId, cfg: Config, fileCountry: string,
): Account {
  const a = blankAccount(lane, cfg.lanes[lane].tag);
  a.brand = pick(row, "Brand", "Brand Name", "Company Name", "Company", "Account Name", "seller name", "Name");
  a.website = pick(row, "Website", "Company Website", "domain", "Company Domain Name", "seller url");
  a.domain = domainOf(a.website) || domainOf(pick(row, "Email", "Mail"));
  a.companyLinkedIn = pick(row, "Company Linkedin Url", "Company LinkedIn", "linkedin_url");
  a.country = normalizeCountry(
    pick(row, "Marketplace", "Country", "Company Country", "Seller Country/Region") || fileCountry,
  );
  if (fileCountry && !["US", "UK"].includes(a.country)) a.country = fileCountry;

  const revRaw = pick(row, "Annual Revenue", "revenue_usd", "Revenue");
  a.revenueUsd = parseRevenue(revRaw);
  a.revenueLabel = revRaw;
  a.employees = parseIntSafe(pick(row, "# Employees", "Employees", "Est. Team Size", "Team Size"));

  a.referenceAsin = pick(row, "Reference ASIN", "ASIN", "asin");
  a.category = matchCategory(pick(row, "Category", "Primary Category", "Industry", "category"), cfg.categories);
  a.subCategory = pick(row, "Sub-category", "Subcategory", "Sub-Category", "subcategory");
  a.bsr = parseIntSafe(pick(row, "BSR", "Best Sellers Rank"));

  a.amazonPresence = yn(pick(row, "Amazon Presence"));
  a.aPlusContent = yn(pick(row, "A+ Content", "A+ PDP", "A+ content", "A+tier"));
  a.productVideo = yn(pick(row, "Product Video", "Videos", "product video"));
  a.brandStore = yn(pick(row, "Brand Store", "Brand store", "Amazon Brand Store", "brand store"));
  a.sponsoredAds = yn(pick(row, "Sponsored Ads", "Runs Sponsored Ads"));
  if (a.referenceAsin && !a.amazonPresence) a.amazonPresence = "Y";
  if (/amazon\.(com|co\.uk)\/stores\//i.test(pick(row, "Amazon Brand Store", "Brand store link", "Amazon URL"))) {
    a.brandStore = "Y";
    a.amazonPresence = "Y";
  }
  return a;
}

/** Collapse duplicate rows of one brand inside a lane, keeping the best-ranked listing. */
export function collapseByBrand(accounts: Account[]): Account[] {
  const byKey = new Map<string, Account>();
  for (const a of accounts) {
    const key = `${a.country}|${a.domain || brandKey(a.brand)}`;
    const prev = byKey.get(key);
    if (!prev) { byKey.set(key, a); continue; }
    if (a.bsr !== null && (prev.bsr === null || a.bsr < prev.bsr)) {
      a.contacts = [...prev.contacts, ...a.contacts];
      a.signals = [...prev.signals, ...a.signals];
      byKey.set(key, a);
    } else {
      prev.contacts.push(...a.contacts);
      prev.signals.push(...a.signals);
    }
  }
  return [...byKey.values()];
}
