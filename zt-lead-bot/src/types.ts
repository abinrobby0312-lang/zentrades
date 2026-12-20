export type Trade = "Electrical" | "Plumbing" | "HVAC";

export interface Review { date: string; text: string; ownerReply?: boolean; reply?: string }
/** A review as read off the Maps page: relative date, text, and the owner's response if any. */
export interface RawReview { date: string; text: string; reply?: string }

export interface Persona {
  firstName: string;
  lastName: string;
  title: string;
  email: string;
  phone: string;
  rank: 1 | 2;
  source: string;      // website / BBB / Google owner reply ...
  sourceUrl: string;
  ownContact: boolean; // false -> company email/phone repeated
  linkedIn: string;
}

export interface Lead {
  name: string;
  domain: string;
  website: string;
  phone: string;
  email: string;
  street: string;
  city: string;
  state: string;
  postal: string;
  country: "United States" | "Canada" | "";
  trades: Trade[];
  mainTrade: Trade | null;
  types: string[];
  mapsUrl: string;
  placeId: string;
  open24: "Yes" | "No" | "Not Captured";
  reviews: Review[];
  reviewCount: number | null;
  recentReviews: number;
  recentPlus: boolean;
  latestReview: Review | null;
  siteText: string;
  siteFetched: "chromium render" | "static page fetch" | "failed" | "";
  workMix: "Residential" | "Residential & Commercial" | "Commercial" | "Not stated";
  employees: number | null;
  employeesSource: string;
  competitor: string;
  competitorProof: string;
  accounting: string;
  softwareVerify: "Confirmed" | "Check Site" | "Ask on Call";
  scanned: boolean;
  personas: Persona[];
  notes: string[];
  source: "Google" | "BBB";
  status: "New" | "Void" | "Rejected" | "Spare" | "Backlog";
  reason: string;
  score: number;
  tier: "A" | "B" | "C" | "";
  metro: string;
}

export function blankLead(): Lead {
  return {
    name: "", domain: "", website: "", phone: "", email: "", street: "", city: "", state: "", postal: "", country: "",
    trades: [], mainTrade: null, types: [], mapsUrl: "", placeId: "", open24: "Not Captured", reviews: [],
    reviewCount: null, recentReviews: 0, recentPlus: false, latestReview: null, siteText: "", siteFetched: "",
    workMix: "Not stated", employees: null, employeesSource: "", competitor: "", competitorProof: "", accounting: "",
    softwareVerify: "Ask on Call", scanned: false, personas: [], notes: [], source: "Google", status: "New", reason: "",
    score: 0, tier: "", metro: "",
  };
}

export interface Config {
  rulesExpire: string;
  target: number;
  rawTarget: number;
  mixes: Record<string, Record<Trade, number>>;
  searchTerms: Record<Trade, string[]>;
  tradeKeywords: Record<Trade, string[]>;
  excludeKeywords: string[];
  franchiseBrands: string[];
  keepSignals: string[];
  rejectSignals: string[];
  softwareSignatures: Record<string, string[]>;
  accountingSignatures: Record<string, string[]>;
  scanLinkWords: string[];
  maxScanPages: number;
  maxGuessPages?: number;
  decisionMakerTitles: string[];
  rankOneTitles: string[];
  intentWindowDays: number;
  maxIntentAgeDays: number;
  hubspot: { portalId: string; apiBase: string };
  browser?: { pauseMs: number; maxResultsPerSearch: number; maxReviews: number; navTimeoutMs: number };
  metros: [string, string][];
}

export type FetchFn = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; url?: string; text(): Promise<string>; json(): Promise<any> }>;

/** A fetched page. requests = every URL the page loaded (scripts, iframes, XHR), when rendered in Chromium. */
export interface PageResult { html: string; finalUrl: string; requests: string[] }
export type PageGetter = ((url: string) => Promise<PageResult | null>) & { label: "chromium render" | "static page fetch" };

/** Google Maps + rendered pages through a real browser (Chromium). Injected so tests can fake it. */
export interface BrowserSource {
  search(term: string, city: string, state: string): Promise<import("./sources/maps.ts").MapsCard[]>;
  place(url: string): Promise<import("./sources/maps.ts").MapsPlace | null>;
  reviews(url: string): Promise<RawReview[]>;
  renderGet: PageGetter;
  fetch: FetchFn;
  close(): Promise<void>;
}

/** Thrown when Google shows a human check. The run stops using Maps; it is never bypassed. */
export class MapsBlockedError extends Error {}
