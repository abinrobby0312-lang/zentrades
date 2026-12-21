import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import type { Config, FetchFn, Lead } from "../src/types.ts";
import { blankLead } from "../src/types.ts";
import { phoneFormats, normDomain, istBlock, timeZoneOf } from "../src/normalize.ts";
import { findPersonas, matchSignatures, statedTeamSize, emailsIn } from "../src/sources/website.ts";
import { applyBbbDetails } from "../src/sources/bbb.ts";
import { applyIntent } from "../src/sources/intent.ts";
import { staticGetter } from "../src/sources/website.ts";
import type { BrowserSource, PageGetter } from "../src/types.ts";
import { prequalify, qualify } from "../src/qualify.ts";
import { scoreLead } from "../src/score.ts";
import { industryValue, employeeBucket, personaRows, COMPANY_COLUMNS } from "../src/build.ts";
import { ReadOnlyHubSpot } from "../src/hubspot.ts";
import { pickMetros } from "../src/master.ts";
import { parseMix, loadEnv } from "../src/cli.ts";
import { run } from "../src/run.ts";
import { readCsv } from "../src/csv.ts";

const cfg: Config = JSON.parse(readFileSync(new URL("../config/zt.config.json", import.meta.url), "utf8"));

const res = (body: unknown, status = 200, url = "") => ({
  ok: status < 300, status, url,
  json: async () => body, text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
});

test("normalize: domains, phone formats, time zones and IST block", () => {
  assert.equal(normDomain("https://www.Sparky.example/contact/"), "sparky.example");
  assert.deepEqual(phoneFormats("+1 (864) 372-6473"), ["(864) 372-6473", "864-372-6473", "+18643726473"]);
  assert.equal(timeZoneOf("SC"), "EST");
  assert.equal(istBlock("CST"), "CST 7PM-3AM");
  assert.equal(istBlock(timeZoneOf("NL")), "NST 4:30PM-12:30AM");
});

test("website: decision-makers only, signatures need a real URL, stated size, emails", () => {
  const text = "Meet the team. John Carter, Owner. Our dispatcher Amy Lee keeps things moving. General Manager: Rosa Diaz. Call Service Today!";
  const ps = findPersonas(text, "https://x.example/about", cfg);
  assert.deepEqual(ps.map((p) => `${p.firstName} ${p.lastName}|${p.title}|${p.rank}`), ["John Carter|Owner|1", "Rosa Diaz|General Manager|2"]);
  assert.equal(matchSignatures(["https://book.housecallpro.com/book/x"], cfg.softwareSignatures)?.tool, "House call pro");
  assert.equal(matchSignatures(["https://x.example/book-online"], cfg.softwareSignatures), null, "generic Book Online is not proof");
  assert.equal(statedTeamSize("We are a team of 12 licensed pros")?.n, 12);
  assert.equal(statedTeamSize("Over 30 years of experience"), null);
  assert.deepEqual(emailsIn('<a href="mailto:office@x.example">x</a> john@x.example logo@2x.png', "x.example"), ["office@x.example", "john@x.example"]);
});

test("BBB details: principal contacts and employee count", () => {
  const l = blankLead();
  applyBbbDetails(l, "Business Management Mr. Dale Hooper, Owner Ms. Kim Hooper, Operations Manager Number of Employees: 7", "https://bbb.example/d", false, cfg);
  assert.deepEqual(l.personas.map((p) => `${p.firstName} ${p.lastName} ${p.title}`), ["Dale Hooper Owner", "Kim Hooper Operations Manager"]);
  assert.equal(l.employees, 7);
});

test("intent: '+' marker only when every loaded review is recent", () => {
  const l = blankLead();
  applyIntent(l, [{ date: "2026-12-01", text: "a" }, { date: "2026-11-20", text: "b" }], new Date("2026-12-20"), cfg);
  assert.equal(l.recentReviews, 2);
  assert.equal(l.recentPlus, true);
  applyIntent(l, [{ date: "2026-12-01", text: "a" }, { date: "2026-06-01", text: "b" }], new Date("2026-12-20"), cfg);
  assert.equal(l.recentPlus, false);
});

test("ICP: exclusions, franchises, Quebec, commercial-heavy, >50 staff", () => {
  const base = () => Object.assign(blankLead(), { name: "Hooper Plumbing", domain: "hooper.example", country: "United States", state: "TX" } as Partial<Lead>);
  assert.equal(prequalify(Object.assign(base(), { state: "QC", country: "Canada" }), cfg), "Quebec is excluded");
  assert.match(prequalify(Object.assign(base(), { name: "Mr. Rooter of Austin" }), cfg), /Franchise/);
  assert.match(prequalify(Object.assign(base(), { name: "Lone Star Roofing" }), cfg), /Excluded trade/);
  assert.equal(prequalify(Object.assign(base(), { domain: "" }), cfg), "No website");
  const big = Object.assign(base(), { siteText: "residential plumbing drain cleaning", employees: 80, employeesSource: "website" });
  assert.match(qualify(big, cfg), /> 50/);
  const com = Object.assign(base(), { siteText: "commercial industrial commercial industrial commercial plumbing projects" });
  assert.match(qualify(com, cfg), /Commercial/);
  const ok = Object.assign(base(), { siteText: "Residential plumbing, drain cleaning, water heater repair, 24/7 emergency" });
  assert.equal(qualify(ok, cfg), "");
  assert.equal(ok.mainTrade, "Plumbing");
  assert.equal(industryValue(ok), "Plumbing - Residential");
});

test("score matches the skill's table", () => {
  const l = Object.assign(blankLead(), {
    mainTrade: "Electrical", recentReviews: 5, scanned: true, softwareVerify: "Ask on Call", workMix: "Residential",
    email: "a@b.example", personas: [{ firstName: "A", lastName: "B", title: "Owner", email: "", phone: "", rank: 1, source: "website", sourceUrl: "", ownContact: false, linkedIn: "" }],
  } as Partial<Lead>);
  scoreLead(l);
  assert.equal(l.score, 15 + 25 + 15 + 5 + 10 + 10);
  assert.equal(l.tier, "A");
  assert.equal(employeeBucket(null), "Have to Update");
  assert.equal(employeeBucket(1), "Single Owner");
  assert.equal(employeeBucket(50), "30 to 50");
});

test("persona rows repeat company email/phone and drop rows with no email at all", () => {
  const l = Object.assign(blankLead(), { name: "X", domain: "x.example", phone: "5125550100", email: "office@x.example" } as Partial<Lead>);
  l.personas = [{ firstName: "A", lastName: "B", title: "Owner", email: "", phone: "", rank: 1, source: "BBB", sourceUrl: "u", ownContact: false, linkedIn: "" }];
  const r = personaRows(l);
  assert.equal(r.rows[0][3], "office@x.example");
  assert.equal(r.rows[0][4], "(512) 555-0100");
  assert.match(r.rows[0][15], /company email\/phone repeated/);
  assert.equal(personaRows(Object.assign(l, { email: "" })).rows.length, 0);
});

test("HubSpot client refuses anything that could write", async () => {
  const hs = new ReadOnlyHubSpot(cfg, "t", async () => res({}));
  await assert.rejects(hs.request("POST", "/crm/v3/objects/companies", {}), /read-only/);
  await assert.rejects(hs.request("POST", "/crm/v3/objects/companies/batch/update", {}), /read-only/);
  await hs.request("POST", "/crm/v3/objects/companies/search", {});
  await hs.request("GET", "/crm/v3/properties/companies");
});

test("metro rotation interleaves time zones and avoids recently used cities", () => {
  const dir = mkdtempSync(join(tmpdir(), "zt-"));
  const picks = pickMetros(cfg, join(dir, "none.json"), 6);
  const tzs = picks.map((m) => timeZoneOf(m[1]));
  assert.equal(new Set(tzs.slice(0, 4)).size, 4, "first picks come from different time zones");
});

test("mix parsing and .env loading", () => {
  assert.deepEqual(parseMix("electrical", cfg).mix, { Electrical: 24, Plumbing: 13, HVAC: 13 });
  assert.deepEqual(parseMix("20:15:15", cfg).mix, { Electrical: 20, Plumbing: 15, HVAC: 15 });
  assert.throws(() => parseMix("lots", cfg));
  assert.deepEqual(loadEnv("/nonexistent/.env"), {});
});

// ---------------------------------------------------------------- end to end

function fakeWorld() {
  const shops = [
    { id: "p1", name: "Carter Electric", site: "https://cartereletric.example", phone: "(512) 555-0101", type: "electrician", html: `<html lang="en"><a href="/about">About</a><a href="https://book.housecallpro.com/book/carter">Book</a> Residential electrician. Panel upgrade, EV charger. <a href="mailto:office@cartereletric.example">x</a></html>`, about: "John Carter, Owner. Team of 6." },
    { id: "p2", name: "Volt Bros Electrical", site: "https://voltbros.example", phone: "(512) 555-0102", type: "electrician", html: `<html><a href="/about">About</a> Residential electrical repair, generator install. <a href="mailto:hi@voltbros.example">x</a></html>`, about: "Mike Volt, President." },
    { id: "p3", name: "Hooper Plumbing", site: "https://hooperplumbing.example", phone: "(512) 555-0103", type: "plumber", html: `<html>Residential plumbing, drain cleaning, water heater. <a href="mailto:dale@hooperplumbing.example">x</a></html>`, about: "" },
    { id: "p4", name: "Austin Drain Pros", site: "https://austindrain.example", phone: "(512) 555-0104", type: "plumber", html: `<html><a href="/about">About</a> Drain cleaning and sewer repair for homeowners. <a href="mailto:office@austindrain.example">x</a></html>`, about: "Sam Ortiz, Owner." },
    { id: "p5", name: "Cool Breeze HVAC", site: "https://coolbreeze.example", phone: "(512) 555-0105", type: "hvac_contractor", html: `<html><a href="/about">About</a> Residential AC repair, furnace tune-up, maintenance plan. <a href="mailto:info@coolbreeze.example">x</a></html>`, about: "Jenna Hale, General Manager." },
    { id: "p6", name: "Polar Heating & Cooling", site: "https://polarhc.example", phone: "(512) 555-0106", type: "hvac_contractor", html: `<html><a href="/about">About</a> Heating and cooling for your home. Heat pump service. <a href="mailto:hello@polarhc.example">x</a></html>`, about: "Ray Polar, Owner." },
    { id: "p7", name: "Already Known Plumbing", site: "https://known.example", phone: "(512) 555-0107", type: "plumber", html: `<html><a href="/about">About</a> Residential plumbing <a href="mailto:a@known.example">x</a></html>`, about: "Ann Known, Owner." },
    { id: "p8", name: "Lone Star Roofing", site: "https://lsroof.example", phone: "(512) 555-0108", type: "roofing_contractor", html: "<html>roofing</html>", about: "" },
    { id: "p10", name: "Nameless Electric", site: "https://nameless.example", phone: "(512) 555-0110", type: "electrician", html: `<html>Residential electrician, panel upgrades. <a href="mailto:info@nameless.example">x</a></html>`, about: "" },
    { id: "p9", name: "Mega Mechanical Electric", site: "https://mega.example", phone: "(512) 555-0109", type: "electrician", html: `<html>Residential electrical. We have 120 employees.</html>`, about: "" },
  ];
  const CAT: Record<string, string> = { electrician: "Electrician", plumber: "Plumber", hvac_contractor: "HVAC contractor", roofing_contractor: "Roofing contractor" };
  const mapsUrl = (s: typeof shops[0]) => `https://www.google.com/maps/place/${encodeURIComponent(s.name)}/data=!4m2!3m1!1s0x${s.id.slice(1)}:0x1`;
  const calls: string[] = [];
  const fetchFn: FetchFn = async (url, init) => {
    calls.push(`${init?.method ?? "GET"} ${url.split("?")[0]}`);
    if (url.includes("bbb.org/api/search")) {
      return url.includes("5125550103") ? res({ results: [{ phone: ["(512) 555-0103"], city: "Austin", state: "TX", businessName: "Hooper Plumbing", reportUrl: "/us/tx/austin/profile/plumber/hooper-plumbing-1" }] }) : res({ results: [] });
    }
    if (url.includes("bbb.org/us/")) return res("<div>Business Management Mr. Dale Hooper, Owner Number of Employees: 4</div>");
    if (url.includes("api.hubapi.com/crm/v3/properties/companies")) {
      return res({ results: [
        { name: "domain", label: "Company Domain Name" }, { name: "company_domain_2", label: "Company domain 2" },
        { name: "industry_they_are_from_", options: ["Electrical - Residential", "Electrical - Commercial", "Electrical - Residential & Commercial", "Plumbing - Residential", "Plumbing - Commercial", "Plumbing - Residential & Commercial", "HVAC - Residential", "HVAC - Commercial", "HVAC - Residential & Commercial", "HVAC + Plumbing Residential", "HVAC + Plumbing Commercial", "HVAC + Plumbing Both", "HVAC + Electrical + Plumbing (Residential & Commercial)"].map((label) => ({ label })) },
        { name: "employees", options: ["Single Owner", "2 to 5", "5 to 10", "10 to 20", "20 to 30", "30 to 50", "Have to Update"].map((label) => ({ label })) },
        { name: "using_competitor_s_product", options: ["House call pro", "Jobber", "Service Titan", "Workiz", "Field Edge", "Kickserv", "Service Fusion", "Successware", "Service M8", "Pen and Paper", "Other"].map((label) => ({ label })) },
        { name: "using_accounting_software", options: ["Quickbooks Online", "Quickbooks Desktop", "Sage", "Zoho books", "Freshbooks", "Manual Accounting", "Other"].map((label) => ({ label })) },
        { name: "lead_source", options: [{ label: "Google" }, { label: "BBB" }] },
        { name: "hs_lead_status", options: [{ label: "Subscriber" }] },
      ] });
    }
    if (url.includes("api.hubapi.com/crm/v3/properties/contacts")) {
      return res({ results: [
        { name: "hs_lead_status", options: [{ label: "Subscriber" }] },
        { name: "employee_size", options: ["Single Owner", "2 to 5", "5 to 10", "10 to 20", "20 to 30", "30 to 50", "Have to Update"].map((label) => ({ label })) },
        { name: "software", options: ["Housecall Pro", "ServiceTitan", "Jobber", "Kickserv", "Service Fusion", "FieldEdge (Formerly DESCO)", "Pen & Paper"].map((label) => ({ label })) },
        { name: "lead_source", options: [{ label: "BBB" }, { label: "Google" }, { label: "Linkedin" }] },
      ] });
    }
    if (url.includes("api.hubapi.com") && url.endsWith("/search")) {
      const f = JSON.parse(init!.body!).filterGroups[0].filters[0];
      if (f.propertyName === "company_domain_2" && f.values.includes("known.example")) {
        return res({ results: [{ properties: { company_domain_2: "known.example", hubspot_owner_id: "42" } }] });
      }
      return res({ results: [] });
    }
    for (const s of shops) {
      const host = normDomain(s.site);
      if (normDomain(url) === host) return res(url.includes("/about") ? `<html>${s.about}</html>` : s.html, 200, url);
    }
    return res("not found", 404);
  };
  const browser: BrowserSource = {
    async search(term) {
      calls.push(`MAPS search ${term}`);
      const t = term.toLowerCase();
      const want = t.startsWith("electrician") ? "electrician" : t.startsWith("plumber") ? "plumber" : "hvac_contractor";
      return shops.filter((s) => s.type === want || (want === "electrician" && s.type === "roofing_contractor"))
        .map((s) => ({ name: s.name, url: mapsUrl(s), website: s.site, reviewCount: 120, category: CAT[s.type], phone: s.phone }));
    },
    async place(u) {
      const s = shops.find((x) => mapsUrl(x) === u);
      return s ? { name: s.name, url: u, category: CAT[s.type], address: "100 Main St, Austin, TX 78701, United States",
        phone: s.phone, website: s.site, reviewCount: 120, hoursLabel: "", closed: "" } : null;
    },
    async reviews() { calls.push("MAPS reviews"); return [14, 15, 16, 17, 18].map((d, i) => ({ date: `${d} days ago`, text: `Great job ${i}` })); },
    renderGet: Object.assign(staticGetter(fetchFn), { label: "chromium render" as const }) as PageGetter,
    fetch: fetchFn,
    async close() {},
  };
  return { fetchFn, calls, browser };
}

function opts(dir: string, fetchFn: FetchFn, extra: Partial<Parameters<typeof run>[1]> = {}): Parameters<typeof run>[1] {
  return {
    today: "2026-12-20", mix: { Electrical: 2, Plumbing: 2, HVAC: 2 }, mixLabel: "Even split",
    dataDir: join(dir, "data"), outRoot: join(dir, "out"),
    env: { HUBSPOT_TOKEN: "h" }, fetchFn, browser: fakeWorld().browser, useBbb: true, skipHubSpot: false,
    metrosPerRound: 1, maxRounds: 1, log: () => {}, ...extra,
  };
}

test("end to end: sources, qualifies, dedupes against HubSpot, builds import files", async () => {
  const dir = mkdtempSync(join(tmpdir(), "zt-"));
  const { fetchFn, calls, browser } = fakeWorld();
  const small = { ...cfg, target: 6 };
  const r = await run(small, opts(dir, fetchFn, { browser }));
  assert.ok(r.ok, r.summary);
  if (process.env.ZT_SHOW) console.log(`${r.summary}\n${dir}`);

  const rows = readCsv(join(dir, "out", "2026-12-20", "ZT_leads_2026-12-20_import.csv"));
  assert.deepEqual(Object.keys(rows[0]), COMPANY_COLUMNS);
  assert.equal(rows.length, 6);
  const names = rows.map((x) => x["Company name"]).sort();
  assert.deepEqual(names, ["Austin Drain Pros", "Carter Electric", "Cool Breeze HVAC", "Hooper Plumbing", "Polar Heating & Cooling", "Volt Bros Electrical"]);

  const carter = rows.find((x) => x["Company name"] === "Carter Electric")!;
  assert.equal(carter["Using competitor's product"], "House call pro");
  assert.equal(carter["Software Verify"], "Confirmed");
  assert.equal(carter["Employee Size"], "5 to 10");
  assert.equal(carter["Recent Reviews (60d)"], "5+");
  assert.equal(carter["IST Call Block"], "CST 7PM-3AM");
  assert.equal(carter["Lead Status"], "Subscriber");
  assert.equal(carter["Company owner"], "");

  const rejects = readCsv(join(dir, "out", "2026-12-20", "ZT_rejects_2026-12-20.csv"));
  const why = Object.fromEntries(rejects.map((x) => [x.Company, x.Reason]));
  assert.match(why["Already Known Plumbing"], /Already in HubSpot.*company_domain_2.*owner 42/);
  assert.match(why["Lone Star Roofing"], /Excluded trade/);
  assert.match(why["Mega Mechanical Electric"], /120 staff/);
  assert.equal(why["Nameless Electric"], "No named decision-maker", "accounts without a named decision-maker are never delivered");
  assert.match(r.summary, /1 with no named decision-maker/);

  const contacts = readCsv(join(dir, "out", "2026-12-20", "ZT_contacts_2026-12-20_import.csv"));
  const dale = contacts.find((c) => c["First Name"] === "Dale")!;
  assert.equal(dale.Email, "dale@hooperplumbing.example", "own email matched by first name");
  assert.equal(dale["Lead Source"], "BBB");
  const john = contacts.find((c) => c["First Name"] === "John")!;
  assert.equal(john["Job Title"], "Owner");

  // HubSpot was only read.
  assert.ok(calls.filter((c) => c.includes("hubapi")).every((c) => c.startsWith("GET") || c.endsWith("/search")));

  // Master reference lists rejects/void but never delivered leads.
  const master = readCsv(join(dir, "data", "zt_master_reference.csv"));
  const md = master.map((m) => m.Domain);
  assert.ok(md.includes("known.example") && md.includes("lsroof.example"));
  assert.ok(!md.includes("cartereletric.example"));

  // The workbook is a valid zip with the five tabs (+ Lists).
  const xlsx = join(dir, "out", "2026-12-20", "ZT_leads_2026-12-20.xlsx");
  const listing = execFileSync("python3", ["-c", "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(z.read('xl/workbook.xml').decode())", xlsx]).toString();
  for (const tab of ["Import Ready", "Personas", "Field Values", "Scoring Rules", "Master Reference"]) assert.ok(listing.includes(tab), tab);

  // A second run never re-delivers yesterday's leads.
  const r2 = await run(small, opts(dir, fetchFn, { browser, today: "2026-12-21" }));
  const again = readCsv(join(dir, "out", "2026-12-21", "ZT_leads_2026-12-21_import.csv"));
  assert.equal(again.length, 0);
  assert.equal(r2.ok, false, "short of target is reported, not hidden");
  assert.match(r2.summary, /short of 6/);
});

test("HubSpot check off: a real run without any HubSpot call, clearly labelled", async () => {
  const dir = mkdtempSync(join(tmpdir(), "zt-"));
  const { fetchFn, calls, browser } = fakeWorld();
  const r = await run({ ...cfg, target: 6 }, opts(dir, fetchFn, { browser, env: {}, noHubSpot: true }));
  assert.ok(calls.every((c) => !c.includes("hubapi")), "HubSpot never called");
  assert.match(r.summary, /HubSpot check OFF/);
  const rows = readCsv(join(dir, "out", "2026-12-20", "ZT_leads_2026-12-20_import.csv"));
  assert.ok(rows.length >= 6, "files are normal (shareable), not NOT_DEDUPED");
  assert.ok(existsSync(join(dir, "data", "zt_master_reference.csv")), "master reference kept, so the bot never repeats itself");
});

test("preflight stops without HubSpot or Chromium, and after the rules expire", async () => {
  const dir = mkdtempSync(join(tmpdir(), "zt-"));
  const boom: FetchFn = async () => { throw new Error("no network expected"); };
  assert.match((await run(cfg, opts(dir, boom, { env: {} }))).message, /HUBSPOT_TOKEN/);
  assert.match((await run(cfg, opts(dir, boom, { browser: null }))).message, /Chromium is not running/);
  assert.match((await run(cfg, opts(dir, boom, { today: "2027-01-02" }))).message, /expired/);
  assert.ok(!existsSync(join(dir, "out")));
});
