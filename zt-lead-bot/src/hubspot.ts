/**
 * HubSpot dedupe (skill step 5), via the CRM API instead of the browser.
 * READ-ONLY by construction: the client below refuses every call that is not a GET or a POST
 * to a /search endpoint, so the bot cannot create, edit or delete anything — even by mistake.
 * Use a private-app token with only crm.objects.companies.read, crm.objects.contacts.read
 * and crm.schemas.*.read scopes.
 *
 * Layers: a) domain on Company Domain Name + "Company domain 2/3"  b) phone in 3 formats
 *         c) contact email domain  d) company name token, confirmed by city AND phone.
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
  search(object: "companies" | "contacts", filters: any[], properties: string[]) {
    return this.request("POST", `/crm/v3/objects/${object}/search`, {
      filterGroups: [{ filters }], properties, limit: 100,
    });
  }
}

/** Finds the company properties labelled like "Company domain 2/3" (internal names differ per portal). */
export async function domainProperties(hs: ReadOnlyHubSpot): Promise<string[]> {
  const props: any[] = (await hs.request("GET", "/crm/v3/properties/companies")).results ?? [];
  const extra = props.filter((p) => /domain\s*[23]/i.test(p.label ?? "")).map((p) => p.name);
  return ["domain", ...extra];
}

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

  // a) domains, across every domain property
  const domainProps = await domainProperties(hs);
  for (const prop of domainProps) {
    for (const group of chunk(open().filter((l) => l.domain), 50)) {
      const res = await hs.search("companies", [{ propertyName: prop, operator: "IN", values: group.map((l) => l.domain) }], [...props, prop]);
      for (const rec of res.results ?? []) {
        const d = normDomain(rec.properties?.[prop] ?? "");
        for (const l of group) if (l.domain === d && l.status === "New") voidIt(l, `domain match on ${prop}`, rec);
      }
    }
  }
  // b) phone in three formats
  for (const group of chunk(open().filter((l) => digits(l.phone)), 30)) {
    const values = group.flatMap((l) => phoneFormats(l.phone));
    const res = await hs.search("companies", [{ propertyName: "phone", operator: "IN", values }], props);
    for (const rec of res.results ?? []) {
      const d = digits(rec.properties?.phone ?? "");
      for (const l of group) if (d && digits(l.phone) === d && l.status === "New") voidIt(l, "phone match", rec);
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
  // d) name token, confirmed by city AND phone (phone alone is not proof)
  for (const l of open()) {
    const token = l.name.split(/\s+/).find((w) => w.length > 3 && !/plumb|electric|heating|cooling|hvac|services?|company|inc|llc/i.test(w));
    if (!token) continue;
    const res = await hs.search("companies", [{ propertyName: "name", operator: "CONTAINS_TOKEN", value: token }], props);
    const rec = (res.results ?? []).find((r: any) =>
      String(r.properties?.city ?? "").toLowerCase() === l.city.toLowerCase() && digits(r.properties?.phone ?? "") === digits(l.phone));
    if (rec) voidIt(l, `name '${token}' + city + phone`, rec);
  }
  return { voided: leads.filter((l) => l.status === "Void").length };
}
