export type LaneId = "D2C" | "BSR" | "NEW_RELEASES" | "HIGH_INTENT";
export type YN = "Y" | "N" | "";

export interface Signal {
  type: "hiring" | "rebrand" | "expansion" | "ad-spend" | "funding" | "marketplace-launch" | "other";
  note: string;
  url?: string;
  date?: string;
}

/** One account (brand) moving through the pipeline. */
export interface Account {
  lane: LaneId;
  tag: string;
  country: string;
  brand: string;
  website: string;
  domain: string;
  companyLinkedIn: string;
  revenueUsd: number | null;
  revenueLabel: string;
  employees: number | null;
  referenceAsin: string;
  amazonPresence: YN;
  aPlusContent: YN;
  productVideo: YN;
  brandStore: YN;
  sponsoredAds: YN;
  category: string;
  subCategory: string;
  bsr: number | null;
  notes: string[];
  signals: Signal[];
  contacts: Contact[];
  score: number;
  tier: "Tier 1" | "Tier 2" | "Tier 3" | "";
  founderReview: boolean;
  suppression: "Clear" | "Suppressed" | "Re-engage";
  enrichmentStage: "Sourced" | "Audited" | "Enriched" | "Needs audit";
  creditsUsed: number;
  pushedToCrm: boolean;
  crmPushDate: string;
}

export interface Contact {
  firstName: string;
  lastName: string;
  title: string;
  email: string;
  phone: string;
  linkedIn: string;
}

export interface Rejection {
  lane: LaneId;
  brand: string;
  reason: string;
}

export interface Config {
  countries: string[];
  categories: string[];
  icp: {
    revenueUsd: { min: number; max: number };
    employees: { min: number; max: number };
    excludeCompanyKeywords: string[];
    excludeBrands: string[];
  };
  lanes: {
    D2C: { tag: string; enabled: boolean; creditShare: number };
    BSR: { tag: string; enabled: boolean; creditShare: number; bsrMin: number; bsrMax: number };
    NEW_RELEASES: {
      tag: string; enabled: boolean; creditShare: number;
      maxListingAgeMonths: number; minMonthlySales: number; maxMonthlySales: number;
    };
    HIGH_INTENT: { tag: string; enabled: boolean; creditShare: number; minSignalScore: number };
  };
  budget: {
    apolloCreditsTotal: number;
    apolloCreditsMisc: number;
    apolloCreditsPerCountry: Record<string, number>;
    weeklyCreditsPerCountry: number;
  };
  enrichment: { contactsPerAccount: number; personaTitles: string[] };
  dedupe: { reengageMinSignalScore: number };
  scoring: { tier1Min: number; tier2Min: number; founderReviewMin: number };
  crm: { provider: "zoho"; module: string; apiDomain: string };
}

export function blankAccount(lane: LaneId, tag: string): Account {
  return {
    lane, tag, country: "", brand: "", website: "", domain: "", companyLinkedIn: "",
    revenueUsd: null, revenueLabel: "", employees: null, referenceAsin: "",
    amazonPresence: "", aPlusContent: "", productVideo: "", brandStore: "", sponsoredAds: "",
    category: "", subCategory: "", bsr: null, notes: [], signals: [], contacts: [],
    score: 0, tier: "", founderReview: false, suppression: "Clear", enrichmentStage: "Sourced",
    creditsUsed: 0, pushedToCrm: false, crmPushDate: "",
  };
}
