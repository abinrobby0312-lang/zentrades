import type { YN } from "./types.ts";

export function domainOf(url: string): string {
  if (!url) return "";
  let d = url.trim().toLowerCase();
  if (d.includes("@")) d = d.split("@").pop() ?? "";
  d = d.replace(/^[a-z]+:\/\//, "").replace(/^www\./, "");
  d = d.split(/[/?#:]/)[0];
  if (d.includes("amazon.") || d.includes("linkedin.com")) return "";
  return d;
}

const SUFFIXES = /\b(inc|llc|ltd|limited|co|corp|corporation|company|gmbh|plc|store|official|brand|brands|shop)\b\.?/g;

export function brandKey(brand: string): string {
  return brand
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(SUFFIXES, " ")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

/** "$5M-$10M", "$3,176,000.00", "51.7M", "1.2B", "5000000" -> lower bound in USD. */
export function parseRevenue(raw: string): number | null {
  if (!raw) return null;
  const first = raw.split(/-|–|to/i)[0];
  const m = first.replace(/[, $£€]/g, "").match(/^(\d+(?:\.\d+)?)([kmb])?/i);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const unit = (m[2] ?? "").toLowerCase();
  const mult = unit === "b" ? 1e9 : unit === "m" ? 1e6 : unit === "k" ? 1e3 : 1;
  return Math.round(n * mult);
}

export function parseIntSafe(raw: string): number | null {
  if (!raw) return null;
  const first = raw.split(/-|–/)[0];
  const n = parseInt(first.replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

export function yn(raw: string): YN {
  const v = (raw ?? "").trim().toLowerCase();
  if (!v) return "";
  if (["y", "yes", "true", "1", "premium", "basic", "standard"].includes(v)) return "Y";
  if (["n", "no", "false", "0", "none", "n/a"].includes(v)) return "N";
  return "";
}

export function normalizeCountry(raw: string): string {
  const v = (raw ?? "").trim().toLowerCase();
  if (["us", "usa", "united states", "united states of america"].includes(v)) return "US";
  if (["uk", "gb", "united kingdom", "great britain", "england", "scotland", "wales"].includes(v)) return "UK";
  return raw.trim().toUpperCase();
}

/** Map Amazon category strings (incl. UK naming) to the configured category list. */
export function matchCategory(raw: string, categories: string[]): string {
  const v = raw.toLowerCase();
  const aliases: Record<string, string[]> = {
    "Beauty & Personal Care": ["beauty", "personal care", "luxury beauty"],
    "Grocery & Gourmet Food": ["grocery", "gourmet", "food"],
    "Health & Household": ["health", "household", "vitamins", "supplements", "baby & health"],
    "Home & Kitchen": ["home", "kitchen"],
    "Pet Supplies": ["pet"],
    "Sports & Outdoors": ["sports", "outdoors", "fitness"],
  };
  for (const cat of categories) {
    if (v === cat.toLowerCase()) return cat;
    if ((aliases[cat] ?? []).some((a) => v.includes(a))) return cat;
  }
  return "";
}
