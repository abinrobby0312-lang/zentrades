/**
 * HubSpot dedupe (skill step 5), via the CRM API instead of the browser.
 * READ-ONLY by construction: the client below refuses every call that is not a GET or a POST
 * to a /search endpoint, so the bot cannot create, edit or delete anything — even by mistake.
 * Use a private-app token with only crm.objects.companies.read, crm.objects.contacts.read
 * and crm.schemas.*.read scopes.
 *
 * Layers: a) domain on Company Domain Name, "Company domain 2/3" and Website URL, in every common spelling
 *            (bare, www., http(s)://, trailing slash)
 *         b) phone on companies AND contacts: HubSpot's normalized digits field when the portal has it,
 *            plus 8 common formats ((617) 555-0101, 617-555-0101, 617.555.0101, +1 ..., 6175550101 ...)
 *         c) contact email domain
 *         d) company name: same normalized name + same city voids; same name token + same city is
 *            flagged "possible HubSpot match" in Lead Notes for you to check.
 * Every search is paged to the end (not just the first 100 results). Any HubSpot error stops the run:
 * no file is ever written without the full check.
 * Step 0b: re-read live dropdown options and report any value that changed.
 */
import type { Config, FetchFn, Lead } from "./types.ts";
import { phoneFormats, digits, normDomain } from "./normalize.ts";
import { DROPDOWNS } from "./build.ts";

export class ReadOnlyHubSpot {
  private base: string;
  private token: string;
  private fetchFn: FetchFn;
  calls = 0;
  constructor(cfg: Config, token: string, fetchFn: FetchFn) {
    this.base = cfg.hubspot.apiBase;
    this.token = token;
    this.fetchFn = fetchFn;
  }
  async request(method: "GET" | "POST", path: string, body?: unknown): Promise<any> {
    if (method !== "GET" && !(method === "POST" && /\/search$/.test(path))) {
      throw new Error(`Blocked: HubSpot is read-only for this bot (${method} ${path})`);
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      this.calls++;
      const r = await this.fetchFn(`${this.base}${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (r.status === 429) { await new Promise((res) => setTimeout(res, 1100 * (attempt + 1))); continue; }
      if (!r.ok) throw new Error(`HubSpot ${method} ${path} HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
      return r.json();
    }
    throw new Error(`HubSpot ${path} rate-limited 4 times`);
  }
  /** One search, paged to the end. Pauses between pages to stay under HubSpot's search rate limit. */
  async search(object: "companies" | "contacts", filters: any[], properties: string[]): Promise<{ results: any[] }> {
    const results: any[] = [];
    let after: string | undefined;
    for (let page = 0; page < 50; page++) {
      if (this.pauseMs) await new Promise((r) => setTimeout(r, this.pauseMs));
      const res = await this.request("POST", `/crm/v3/objects/${object}/search`, {
        filterGroups: [{ filters }], properties, limit: 100, ...(after ? { after } : {}),
      });
      results.push(...(res.results ?? []));
      after = res.paging?.next?.after;
      if (!after) break;
    }
    return { results };
  }
  pauseMs = 0;
}

/** Company properties that can hold a domain: domain, "Company domain 2/3" (names differ per portal), website. */
export async function domainProperties(hs: ReadOnlyHubSpot): Promise<string[]> {
  const props: any[] = (await hs.request("GET", "/crm/v3/properties/companies")).results ?? [];
  const extra = props.filter((p) => /domain\s*[23]/i.test(p.label ?? "")).map((p) => p.name);
  const website = props.some((p) => p.name === "website") ? ["website"] : [];
  return [...new Set(["domain", ...extra, ...website])];
}

/** Every common way a domain gets typed into HubSpot. IN matches exact values, so all are searched. */
export function domainVariants(d: string): string[] {
  return [d, `www.${d}`, `https://${d}`, `https://www.${d}`, `http://${d}`, `http://www.${d}`, `https://${d}/`, `https://www.${d}/`, `http://www.${d}/`];
}

/** Last 10 digits of a North American number, ignoring an extension ("ext 4", "x12") and a leading 1. */
export function phone10(raw: string): string {
  const d = digits(String(raw).replace(/\s*(?:ext\.?|extension|x|#)\s*\d{1,6}\s*$/i, ""));
  return d.length === 11 && d.startsWith("1") ? d.slice(1) : d.length === 10 ? d : "";
}

/** 10-digit North American number in the formats people actually type. */
export function phoneVariants(raw: string): string[] {
  const d = phone10(raw);
  if (d.length !== 10) return d ? [d] : [];
  const [a, b, c] = [d.slice(0, 3), d.slice(3, 6), d.slice(6)];
  return [...new Set([...phoneFormats(raw), d, `1${d}`, `${a}.${b}.${c}`, `+1 ${a}-${b}-${c}`, `+1 (${a}) ${b}-${c}`, `(${a})${b}-${c}`, `${a} ${b} ${c}`, `(${a}) ${b} ${c}`, `${a}-${b}${c}`, `1-${a}-${b}-${c}`, `1 (${a}) ${b}-${c}`])];
}

async function hasProperty(hs: ReadOnlyHubSpot, object: "companies" | "contacts", name: string): Promise<boolean> {
  const props: any[] = (await hs.request("GET", `/crm/v3/properties/${object}`)).results ?? [];
  return props.some((p) => p.name === name);
}

const normName = (n: string) => n.toLowerCase().replace(/['’]/g, "").replace(/&/g, " and ").replace(/\b(inc|llc|ltd|co|corp|company|the)\b\.?/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

/** Step 0b: compare live dropdown options with the values this bot writes. */
export async function checkDropdowns(hs: ReadOnlyHubSpot): Promise<string[]> {
  const changes: string[] = [];
  for (const object of ["companies", "contacts"] as const) {
    const props: any[] = (await hs.request("GET", `/crm/v3/properties/${object}`)).results ?? [];
    for (const [prop, values] of Object.entries(DROPDOWNS[object])) {
      const live = props.find((p) => p.name === prop);
      if (!live) { changes.push(`${object}.${prop} not found in portal`); continue; }
      const labels = new Set((live.options ?? []).map((o: any) => o.label));
      for (const v of values) if (!labels.has(v)) changes.push(`${object}.${prop}: "${v}" no longer an option`);
    }
  }
  return changes;
}

const chunk = <T>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export async function dedupeAgainstHubSpot(leads: Lead[], hs: ReadOnlyHubSpot): Promise<{ voided: number }> {
  const open = () => leads.filter((l) => l.status === "New");
  const voidIt = (l: Lead, why: string, rec?: any) => {
    l.status = "Void";
    const owner = rec?.properties?.hubspot_owner_id ? `, owner ${rec.properties.hubspot_owner_id}` : "";
    const last = rec?.properties?.notes_last_updated ? `, last activity ${String(rec.properties.notes_last_updated).slice(0, 10)}` : "";
    l.reason = `Already in HubSpot (${why}${owner}${last})`;
  };
  const props = ["name", "domain", "phone", "city", "hubspot_owner_id", "notes_last_updated"];

  // a) domains, across every domain property and spelling
  const domainProps = await domainProperties(hs);
  for (const prop of domainProps) {
    for (const group of chunk(open().filter((l) => l.domain), 10)) {
      const res = await hs.search("companies", [{ propertyName: prop, operator: "IN", values: group.flatMap((l) => domainVariants(l.domain)) }], [...props, prop]);
      for (const rec of res.results ?? []) {
        const d = normDomain(rec.properties?.[prop] ?? "");
        for (const l of group) if (l.domain === d && l.status === "New") voidIt(l, `domain match on ${prop}`, rec);
      }
    }
  }
  // b) phone, companies and contacts, normalized field + common formats
  const phoneTargets: ["companies" | "contacts", string[]][] = [];
  for (const object of ["companies", "contacts"] as const) {
    const fields = object === "companies" ? ["phone"] : ["phone", "mobilephone"];
    if (await hasProperty(hs, object, "hs_searchable_calculated_phone_number")) fields.push("hs_searchable_calculated_phone_number");
    phoneTargets.push([object, fields]);
  }
  for (const [object, fields] of phoneTargets) {
    for (const field of fields) {
      for (const group of chunk(open().filter((l) => phone10(l.phone)), 10)) {
        const values = field === "hs_searchable_calculated_phone_number"
          ? group.flatMap((l) => [phone10(l.phone), `1${phone10(l.phone)}`])
          : group.flatMap((l) => phoneVariants(l.phone));
        const res = await hs.search(object, [{ propertyName: field, operator: "IN", values }], object === "companies" ? props : ["email", field, "hubspot_owner_id"]);
        for (const rec of res.results ?? []) {
          const d = phone10(rec.properties?.[field] ?? "");
          for (const l of group) if (d && phone10(l.phone) === d && l.status === "New") voidIt(l, `phone match on ${object === "contacts" ? "contact " : ""}${field}`, rec);
        }
      }
    }
  }
  // c) contact email domain
  for (const group of chunk(open().filter((l) => l.domain), 50)) {
    const res = await hs.search("contacts", [{ propertyName: "hs_email_domain", operator: "IN", values: group.map((l) => l.domain) }], ["email", "hs_email_domain", "hubspot_owner_id"]);
    for (const rec of res.results ?? []) {
      const d = normDomain(rec.properties?.hs_email_domain ?? "");
      for (const l of group) if (l.domain === d && l.status === "New") voidIt(l, "contact email domain", rec);
    }
  }
  // d) name: exact normalized name + city voids; token + city is flagged for a human check
  for (const l of open()) {
    const token = l.name.split(/\s+/).find((w) => w.length > 3 && !/plumb|electric|heating|cooling|hvac|services?|company|inc|llc|air|home/i.test(w));
    if (!token) continue;
    // Prefix search, so "Hooper's", "Hoopers" and "Hooper" all match each other.
    const stem = token.toLowerCase().replace(/['’]s$|s$/, "").replace(/[^a-z0-9-]/g, "");
    if (stem.length < 3) continue;
    const res = await hs.search("companies", [{ propertyName: "name", operator: "CONTAINS_TOKEN", value: `${stem}*` }], props);
    const sameCity = (res.results ?? []).filter((r: any) => String(r.properties?.city ?? "").toLowerCase() === l.city.toLowerCase());
    const exact = sameCity.find((r: any) => normName(r.properties?.name ?? "") === normName(l.name));
    if (exact) { voidIt(l, "same name + city", exact); continue; }
    if (sameCity.length) l.notes.push(`Possible HubSpot match: ${sameCity.slice(0, 2).map((r: any) => `"${r.properties?.name}" (${r.properties?.city}, id ${r.id})`).join("; ")} — check before calling`);
  }
  return { voided: leads.filter((l) => l.status === "Void").length };
}
