export type Trade = "Electrical" | "Plumbing" | "HVAC";

export interface Review { date: string; text: string; ownerReply?: boolean }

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
  siteFetched: "browser-free fetch" | "static page fetch" | "failed" | "";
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
  decisionMakerTitles: string[];
  rankOneTitles: string[];
  intentWindowDays: number;
  maxIntentAgeDays: number;
  hubspot: { portalId: string; apiBase: string };
  metros: [string, string][];
}

export type FetchFn = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; url?: string; text(): Promise<string>; json(): Promise<any> }>;
