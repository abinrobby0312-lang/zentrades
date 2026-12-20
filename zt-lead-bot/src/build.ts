/** Import files: the 30 company columns and the persona columns, headers and dropdown values exactly as the skill. */
import type { Lead, Persona } from "./types.ts";
import { fmtPhone, istBlock, timeZoneOf } from "./normalize.ts";

export const COMPANY_COLUMNS = [
  "Company name", "Company Domain Name", "Phone Number", "Email", "Street Address", "City", "State/Region", "Postal Code",
  "Country/Region", "Industry they are from?", "Time Zone", "IST Call Block", "Website URL", "Employee Size",
  "Using competitor's product", "Using Accounting Software", "Software Verify", "Recent Reviews (60d)", "Intent Level",
  "Lead Score", "Lead Tier", "Lead Status", "Lead Source", "Company owner", "HubSpot Owner Email", "Intent Proof URL",
  "Software Proof URL", "24/7 Listed", "Source Date", "Lead Notes",
];

export const PERSONA_COLUMNS = [
  "First Name", "Last Name", "Job Title", "Email", "Phone Number", "Mobile Phone Number", "Company Name", "Website URL",
  "Lead Status", "Contact owner", "Lead Source", "Employee Size", "What Software?", "Persona Rank", "LinkedIn URL",
  "Contact Source", "Source URL",
];

export const INDUSTRY_VALUES = [
  "Electrical - Residential", "Electrical - Commercial", "Electrical - Residential & Commercial",
  "Plumbing - Residential", "Plumbing - Commercial", "Plumbing - Residential & Commercial",
  "HVAC - Residential", "HVAC - Commercial", "HVAC - Residential & Commercial",
  "HVAC + Plumbing Residential", "HVAC + Plumbing Commercial", "HVAC + Plumbing Both",
  "HVAC + Electrical + Plumbing (Residential & Commercial)",
];
export const EMPLOYEE_VALUES = ["Single Owner", "2 to 5", "5 to 10", "10 to 20", "20 to 30", "30 to 50", "Have to Update"];
export const COMPETITOR_VALUES = ["House call pro", "Jobber", "Service Titan", "Workiz", "Field Edge", "Kickserv", "Service Fusion", "Successware", "Service M8", "Pen and Paper", "Other"];
export const ACCOUNTING_VALUES = ["Quickbooks Online", "Quickbooks Desktop", "Sage", "Zoho books", "Freshbooks", "Manual Accounting", "Other"];
export const CONTACT_SOFTWARE: Record<string, string> = {
  "House call pro": "Housecall Pro", "Service Titan": "ServiceTitan", "Jobber": "Jobber", "Kickserv": "Kickserv",
  "Service Fusion": "Service Fusion", "Field Edge": "FieldEdge (Formerly DESCO)", "Pen and Paper": "Pen & Paper",
};

/** Values the bot writes into HubSpot dropdowns — checked live in step 0b. */
export const DROPDOWNS = {
  companies: {
    industry_they_are_from_: INDUSTRY_VALUES,
    employees: EMPLOYEE_VALUES,
    using_competitor_s_product: COMPETITOR_VALUES,
    using_accounting_software: ACCOUNTING_VALUES,
    lead_source: ["Google", "BBB"],
    hs_lead_status: ["Subscriber"],
  },
  contacts: {
    hs_lead_status: ["Subscriber"],
    employee_size: EMPLOYEE_VALUES,
    software: Object.values(CONTACT_SOFTWARE),
    lead_source: ["BBB", "Google", "Linkedin"],
  },
} as const;

export function industryValue(l: Lead): string {
  const t = new Set(l.trades.length ? l.trades : l.mainTrade ? [l.mainTrade] : []);
  const both = l.workMix === "Residential & Commercial";
  if (t.has("HVAC") && t.has("Plumbing") && t.has("Electrical")) return "HVAC + Electrical + Plumbing (Residential & Commercial)";
  if (t.has("HVAC") && t.has("Plumbing")) return both ? "HVAC + Plumbing Both" : "HVAC + Plumbing Residential";
  const main = l.mainTrade ?? "Electrical";
  return `${main} - ${both ? "Residential & Commercial" : "Residential"}`;
}

export function employeeBucket(n: number | null): string {
  if (n === null) return "Have to Update";
  if (n <= 1) return "Single Owner";
  if (n <= 5) return "2 to 5";
  if (n <= 10) return "5 to 10";
  if (n <= 20) return "10 to 20";
  if (n <= 30) return "20 to 30";
  return "30 to 50";
}

export function intentLevel(n: number): string {
  return n >= 20 ? "High" : n >= 5 ? "Medium" : n >= 1 ? "Low" : "None";
}

export function product(l: Lead): string {
  return l.mainTrade === "Electrical" ? "ZenElectrical" : l.mainTrade === "Plumbing" ? "ZenPlumbing" : "ZenHVAC";
}

function mapsProof(l: Lead): string {
  if (l.mapsUrl) return l.mapsUrl;
  return `https://www.google.com/maps/search/${encodeURIComponent(`${l.name} ${l.city} ${l.state}`)}`;
}

export function leadNotes(l: Lead): string {
  const n: string[] = [];
  if (l.latestReview) n.push(`Latest review ${l.latestReview.date}: "${l.latestReview.text.slice(0, 140).replace(/\s+/g, " ")}"`);
  if (l.employeesSource) n.push(`Size source: ${l.employeesSource}`);
  n.push(l.personas.length
    ? `Decision-makers: ${l.personas.map((p) => `${p.firstName} ${p.lastName} (${p.title}, ${p.source})`).join("; ")}`
    : "no named decision-maker found");
  n.push(`Pitch ${product(l)}`);
  if (l.softwareVerify === "Ask on Call") n.push(`Ask on call: "How do you schedule jobs and send invoices today?"`);
  if (l.softwareVerify === "Check Site") n.push("Check site: click Request Service / Book / Pay and watch the address bar (don't submit)");
  n.push(...l.notes.filter((x) => x !== "FRENCH_ONLY"));
  return [...new Set(n)].join(" | ");
}

export function companyRow(l: Lead, today: string): string[] {
  const tz = timeZoneOf(l.state);
  return [
    l.name, l.domain, fmtPhone(l.phone), l.email, l.street, l.city, l.state, l.postal, l.country,
    industryValue(l), tz, istBlock(tz), l.domain ? `https://${l.domain}` : "", employeeBucket(l.employees),
    l.competitor, l.accounting, l.softwareVerify, `${l.recentReviews}${l.recentPlus ? "+" : ""}`, intentLevel(l.recentReviews),
    String(l.score), l.tier, "Subscriber", l.source, "", "", mapsProof(l), l.competitorProof, l.open24, today, leadNotes(l),
  ];
}

/** Persona rows: own email/phone when found, else the company's, noted in Contact Source. */
export function personaRows(l: Lead): { rows: string[][]; repeated: number } {
  let repeated = 0;
  const rows: string[][] = [];
  const sorted: Persona[] = [...l.personas].sort((a, b) => a.rank - b.rank);
  for (const p of sorted) {
    const email = p.email || l.email;
    if (!email) continue;
    const phone = p.phone || l.phone;
    const rep = !p.email || !p.phone;
    if (rep) repeated++;
    rows.push([
      p.firstName, p.lastName, p.title, email, fmtPhone(phone), "", l.name, l.domain ? `https://${l.domain}` : "",
      "Subscriber", "", p.source.startsWith("BBB") ? "BBB" : "Google", employeeBucket(l.employees),
      CONTACT_SOFTWARE[l.competitor] ?? "", p.rank === 1 ? "1 Owner level" : "2 GM or Ops level", p.linkedIn,
      `${p.source}${rep ? ", company email/phone repeated" : ""}`, p.sourceUrl,
    ]);
  }
  return { rows, repeated };
}

export function fieldValuesSheet(): string[][] {
  const mapped: Record<string, [string, string]> = {
    "Company name": ["name", "map"], "Company Domain Name": ["domain", "map"], "Phone Number": ["phone", "map"],
    "Email": ["(none)", "skip"], "Street Address": ["address", "map"], "City": ["city", "map"], "State/Region": ["state", "map"],
    "Postal Code": ["zip", "map"], "Country/Region": ["country", "map"], "Industry they are from?": ["industry_they_are_from_", "map"],
    "Time Zone": ["timezone", "map"], "Website URL": ["website", "map"], "Employee Size": ["employees", "map"],
    "Using competitor's product": ["using_competitor_s_product", "map"], "Using Accounting Software": ["using_accounting_software", "map"],
    "Lead Status": ["hs_lead_status", "map"], "Lead Source": ["lead_source", "map"], "Company owner": ["hubspot_owner_id", "map (blank)"],
  };
  const allowed: Record<string, string[]> = {
    "Industry they are from?": INDUSTRY_VALUES, "Employee Size": EMPLOYEE_VALUES, "Using competitor's product": COMPETITOR_VALUES,
    "Using Accounting Software": ACCOUNTING_VALUES, "Lead Status": ["Subscriber"], "Lead Source": ["Google", "BBB"],
    "Software Verify": ["Confirmed", "Check Site", "Ask on Call"], "Intent Level": ["High", "Medium", "Low", "None"],
    "Lead Tier": ["A", "B", "C"], "24/7 Listed": ["Yes", "No", "Not Captured"],
  };
  return [["Column", "HubSpot property", "Allowed values", "At import"],
    ...COMPANY_COLUMNS.map((c) => [c, mapped[c]?.[0] ?? "(none)", (allowed[c] ?? []).join(" | "), mapped[c]?.[1] ?? "Don't import column"])];
}
