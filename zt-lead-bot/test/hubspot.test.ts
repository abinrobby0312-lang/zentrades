import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Config, FetchFn, Lead } from "../src/types.ts";
import { blankLead } from "../src/types.ts";
import { ReadOnlyHubSpot, dedupeAgainstHubSpot, domainVariants, phoneVariants, phone10 } from "../src/hubspot.ts";
import { sampleCheck, listCheck, report, reformatPhone } from "../src/check-hubspot.ts";

const cfg: Config = JSON.parse(readFileSync(new URL("../config/zt.config.json", import.meta.url), "utf8"));

type Rec = { id: string; properties: Record<string, string> };

/**
 * A fake portal that behaves like HubSpot's search API where it matters: IN is an exact (case-insensitive)
 * value match, CONTAINS_TOKEN matches a whole word, HAS_PROPERTY, and results come back in small pages.
 */
function portal(companies: Rec[], contacts: Rec[], opts: { pageSize?: number; calcPhone?: boolean } = {}) {
  const pageSize = opts.pageSize ?? 2;
  const calls: string[] = [];
  const calc = (r: Rec): Rec => ({ ...r, properties: { ...r.properties, ...(opts.calcPhone && r.properties.phone ? { hs_searchable_calculated_phone_number: phone10(r.properties.phone) } : {}) } });
  const fetchFn: FetchFn = async (url, init) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url}`);
    const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
    const m = url.match(/\/crm\/v3\/properties\/(companies|contacts)$/);
    if (m) {
      const names = m[1] === "companies" ? ["name", "domain", "website", "phone", "city", "company_domain_2", "domain_old"] : ["email", "phone", "mobilephone", "hs_email_domain"];
      if (opts.calcPhone) names.push("hs_searchable_calculated_phone_number");
      const labels: Record<string, string> = { company_domain_2: "Company domain 2", domain_old: "Old website (legacy)" };
      return ok({ results: names.map((name) => ({ name, label: labels[name] ?? name, options: [] })) });
    }
    const s = url.match(/\/crm\/v3\/objects\/(companies|contacts)\/search$/);
    if (s && method === "POST") {
      const body = JSON.parse(init!.body!);
      const f = body.filterGroups[0].filters[0];
      const pool = (s[1] === "companies" ? companies : contacts).map(calc);
      const hit = pool.filter((r) => {
        const v = r.properties[f.propertyName];
        if (f.operator === "HAS_PROPERTY") return Boolean(v);
        if (v === undefined) return false;
        if (f.operator === "IN") return f.values.some((x: string) => x.toLowerCase() === v.toLowerCase());
        if (f.operator === "CONTAINS_TOKEN") {
          const want = f.value.toLowerCase();
          return v.toLowerCase().split(/[^a-z0-9'-]+/).some((t) => want.endsWith("*") ? t.startsWith(want.slice(0, -1)) : t === want);
        }
        if (f.operator === "EQ") return v.toLowerCase() === String(f.value).toLowerCase();
        return false;
      });
      const start = Number(body.after ?? 0);
      const size = Math.min(pageSize, body.limit ?? 100);
      const page = hit.slice(start, start + size);
      return ok({ total: hit.length, results: page, ...(start + size < hit.length ? { paging: { next: { after: String(start + size) } } } : {}) });
    }
    if (s || (method !== "GET")) throw new Error(`unexpected write: ${method} ${url}`);
    return ok({ results: [] });
  };
  return { fetchFn, calls };
}

const lead = (p: Partial<Lead>): Lead => ({ ...blankLead(), name: "Fresh Lead Co", city: "Austin", status: "New", ...p });

test("variants cover the ways people type domains and phones", () => {
  assert.ok(domainVariants("acme.example").includes("https://www.acme.example/"));
  assert.equal(phone10("512 555 0123 ext 4"), "5125550123");
  assert.equal(phone10("+1 (512) 555-0123"), "5125550123");
  assert.equal(phone10("555-0123"), "", "too short to match on");
  const v = phoneVariants("(617) 555-0101");
  for (const f of ["(617) 555-0101", "617-555-0101", "617.555.0101", "6175550101", "+16175550101", "+1 617-555-0101", "16175550101"]) assert.ok(v.includes(f), f);
});

test("dedupe catches messy real-world records, across pages", async () => {
  const companies: Rec[] = [
    // Filler so the matches land on later pages (page size 2).
    ...Array.from({ length: 7 }, (_, i) => ({ id: `f${i}`, properties: { name: `Filler ${i}`, website: "https://www.web-only.example/", city: "X" } })),
    { id: "1", properties: { name: "Web Only Electric", website: "https://www.web-only.example/", city: "Austin" } },
    { id: "2", properties: { name: "Second Domain Plumbing", company_domain_2: "www.second.example", city: "Austin" } },
    { id: "3", properties: { name: "Dotted Phone HVAC", phone: "512.555.0199", city: "Austin" } },
    { id: "4", properties: { name: "Plus Phone Electric", phone: "+1 512-555-0177", city: "Austin" } },
    { id: "5", properties: { name: "Hooper's Plumbing LLC", city: "Austin" } },
    { id: "6", properties: { name: "Hooper Drain", city: "Dallas" } },
    { id: "7", properties: { name: "Carter Services Inc", city: "Austin" } },
  ];
  const contacts: Rec[] = [
    { id: "c1", properties: { email: "a@contact-domain.example", hs_email_domain: "contact-domain.example" } },
    { id: "c2", properties: { email: "b@x.example", mobilephone: "(512) 555 0144" } },
  ];
  const { fetchFn, calls } = portal(companies, contacts);
  const hs = new ReadOnlyHubSpot(cfg, "t", fetchFn);
  const leads = [
    lead({ name: "A", domain: "web-only.example" }),
    lead({ name: "B", domain: "second.example" }),
    lead({ name: "C", phone: "(512) 555-0199" }),
    lead({ name: "D", phone: "512-555-0177" }),
    lead({ name: "E", domain: "contact-domain.example" }),
    lead({ name: "F", phone: "5125550144" }),
    lead({ name: "Hoopers Plumbing", city: "Austin" }),
    lead({ name: "Carter Electric", city: "Austin" }),
    lead({ name: "Brand New Electric", domain: "brandnew.example", phone: "(512) 555-0100" }),
  ];
  await dedupeAgainstHubSpot(leads, hs);
  const by = Object.fromEntries(leads.map((l) => [l.name, l]));
  assert.match(by.A.reason, /domain match on website/, "stored only as a full URL in Website");
  assert.match(by.B.reason, /domain match on company_domain_2/, "stored with www. in Company domain 2");
  assert.match(by.C.reason, /phone match on phone/, "stored as 512.555.0199");
  assert.match(by.D.reason, /phone match on phone/, "stored as +1 512-555-0177");
  assert.match(by.E.reason, /contact email domain/);
  assert.match(by.F.reason, /phone match on contact mobilephone/, "a contact's mobile, typed with spaces");
  assert.match(by["Hoopers Plumbing"].reason, /same name \+ city/, "Hooper's Plumbing LLC = Hoopers Plumbing");
  assert.equal(by["Carter Electric"].status, "New", "same token + city is not proof...");
  assert.ok(by["Carter Electric"].notes.some((n) => /Possible HubSpot match: "Carter Services Inc" \(Austin, id 7\)/.test(n)), "...but it is flagged");
  assert.equal(by["Brand New Electric"].status, "New");
  assert.ok(calls.some((c) => c.includes("/search")) && calls.every((c) => c.startsWith("GET") || c.endsWith("/search")), "read-only");
});

test("uses HubSpot's normalized phone field when the portal has it", async () => {
  const { fetchFn, calls } = portal([{ id: "1", properties: { name: "Odd Format", phone: "512 555 0123 ext 4", city: "Austin" } }], [], { calcPhone: true });
  const l = lead({ phone: "(512) 555-0123" });
  await dedupeAgainstHubSpot([l], new ReadOnlyHubSpot(cfg, "t", fetchFn));
  assert.match(l.reason, /hs_searchable_calculated_phone_number/);
  assert.ok(calls.length > 0);
});

test("check-hubspot sample mode passes on a clean portal and names every miss on a bad one", async () => {
  const companies: Rec[] = [
    { id: "1", properties: { name: "Alpha Electric", domain: "alpha.example", phone: "(617) 555-0101", city: "Boston" } },
    { id: "2", properties: { name: "Beta Plumbing", website: "http://beta.example", phone: "617.555.0102", city: "Boston" } },
  ];
  const good = portal(companies, []);
  const rows = await sampleCheck(new ReadOnlyHubSpot(cfg, "t", good.fetchFn), 10, () => {});
  const r1 = report(rows, ["domain", "website"], 0);
  assert.ok(r1.ok, r1.text);
  assert.match(r1.text, /Domain\/phone checks: 4 of 4 caught/);
  assert.equal(reformatPhone("617.555.0102"), "(617) 555-0102", "phone is typed differently from how HubSpot stores it");

  // A domain kept in a property the bot doesn't search must show up as a miss, not a silent pass.
  const bad = portal([{ id: "9", properties: { name: "Legacy Co", domain_old: "legacy.example", city: "Boston" } }], []);
  const rows2 = await listCheck(new ReadOnlyHubSpot(cfg, "t", bad.fetchFn), ["legacy.example"], []);
  const r2 = report(rows2, ["domain"], 0);
  assert.equal(r2.ok, false);
  assert.match(r2.text, /MISSED.*\n.*legacy\.example/);
});
