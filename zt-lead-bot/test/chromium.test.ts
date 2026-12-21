import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { BrowserSource, Config, FetchFn, PageGetter } from "../src/types.ts";
import { MapsBlockedError, blankLead } from "../src/types.ts";
import { parseAddress, relativeDate, categoryToType, open24FromLabel, placeIdFromUrl, leadFromMaps } from "../src/sources/maps.ts";
import { scanWebsite } from "../src/sources/website.ts";
import { openChromium } from "../src/chromium.ts";
import { run } from "../src/run.ts";
import { readCsv } from "../src/csv.ts";

const cfg: Config = JSON.parse(readFileSync(new URL("../config/zt.config.json", import.meta.url), "utf8"));
const res = (body: unknown, status = 200, url = "") => ({
  ok: status < 300, status, url,
  json: async () => body, text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
});

test("maps parsers: address, relative dates, categories, 24h, place id", () => {
  assert.deepEqual(parseAddress("100 Main St, Austin, TX 78701, United States"),
    { street: "100 Main St", city: "Austin", state: "TX", postal: "78701", country: "United States" });
  assert.deepEqual(parseAddress("55 King St W Unit 4, Toronto, ON M5K 1E7"),
    { street: "55 King St W Unit 4", city: "Toronto", state: "ON", postal: "M5K 1E7", country: "Canada" });
  assert.equal(parseAddress("Montréal, QC H2X 1Y4").state, "QC");
  assert.equal(parseAddress("Somewhere far away").country, "");
  const today = new Date("2026-12-20T12:00:00Z");
  assert.equal(relativeDate("2 weeks ago", today), "2026-12-06");
  assert.equal(relativeDate("Edited a month ago", today), "2026-11-20");
  assert.equal(relativeDate("5 hours ago", today), "2026-12-20");
  assert.equal(relativeDate("a year ago", today), "2025-12-20");
  assert.equal(relativeDate("Local Guide", today), null);
  assert.equal(categoryToType("Electrician"), "electrician");
  assert.equal(categoryToType("Air conditioning contractor"), "hvac_contractor");
  assert.equal(categoryToType("Roofing contractor"), "roofing_contractor");
  assert.equal(open24FromLabel("Monday, Open 24 hours; Tuesday, Open 24 hours; Wednesday, Open 24 hours; Thursday, Open 24 hours; Friday, Open 24 hours; Saturday, Open 24 hours; Sunday, Open 24 hours"), "Yes");
  assert.equal(open24FromLabel("Monday, 8 AM to 5 PM; Tuesday, 8 AM to 5 PM; Wednesday, 8 AM to 5 PM; Thursday, 8 AM to 5 PM; Friday, 8 AM to 5 PM; Saturday, Closed; Sunday, Closed"), "No");
  assert.equal(open24FromLabel(""), "Not Captured");
  assert.equal(placeIdFromUrl("https://www.google.com/maps/place/X/data=!4m7!3m6!1s0x8644b5:0x1a2b!8m2"), "0x8644b5:0x1a2b");
  const l = leadFromMaps({ name: "Volt Co", url: "https://www.google.com/maps/place/Volt/data=!1s0x1:0x2?hl=en", category: "Electrician",
    address: "1 A St, Mesa, AZ 85201", phone: "(480) 555-0100", website: "https://www.voltco.example/", reviewCount: 40, hoursLabel: "", closed: "" }, "Phoenix, AZ");
  assert.equal(l.domain, "voltco.example");
  assert.deepEqual(l.types, ["electrician"]);
  assert.equal(l.mapsUrl, "https://www.google.com/maps/place/Volt/data=!1s0x1:0x2");
});

test("website scan counts tools seen only in the browser's network requests", async () => {
  const l = blankLead();
  l.website = "https://shop.example"; l.domain = "shop.example";
  const getter = Object.assign(async () => ({ html: "<html>Book online</html>", finalUrl: "https://shop.example/",
    requests: ["https://shop.example/app.js", "https://static.servicetitan.com/webscheduler/shim.js"] }), { label: "chromium render" as const }) as PageGetter;
  await scanWebsite(l, cfg, async () => res("", 404), getter);
  assert.equal(l.competitor, "Service Titan");
  assert.equal(l.softwareVerify, "Confirmed");
  assert.equal(l.siteFetched, "chromium render");
});

// ------------------------------------------------------------ end to end with a fake browser

function fakeBrowser(opts: { blockSearch?: boolean } = {}) {
  const shops = [
    { name: "Carter Electric", site: "https://carter.example", cat: "Electrician", html: "John Carter, Owner. Residential electrician. Panel upgrade, EV charger. <a href='mailto:office@carter.example'>x</a>", req: "https://book.housecallpro.com/book/carter" },
    { name: "Hooper Plumbing", site: "https://hooper.example", cat: "Plumber", html: "Dale Hooper, Owner. Residential plumbing, drain cleaning, water heater. <a href='mailto:dale@hooper.example'>x</a>", req: "" },
    { name: "Cool Breeze Air", site: "https://coolbreeze.example", cat: "HVAC contractor", html: "Jenna Hale, President. Residential AC repair, furnace tune-up. <a href='mailto:info@coolbreeze.example'>x</a>", req: "" },
    { name: "Lone Star Roofing", site: "https://lsroof.example", cat: "Roofing contractor", html: "roofing", req: "" },
  ];
  const url = (n: string) => `https://www.google.com/maps/place/${encodeURIComponent(n)}/data=!4m2!3m1!1s0x${n.length}:0x1`;
  const calls: string[] = [];
  const br: BrowserSource = {
    async search(term) {
      calls.push(`search ${term}`);
      if (opts.blockSearch) throw new MapsBlockedError("human check");
      const want = term.startsWith("electrician") ? "Electrician" : term.startsWith("plumber") ? "Plumber" : "HVAC contractor";
      return shops.filter((s) => s.cat === want || (want === "Electrician" && s.cat.startsWith("Roofing")))
        .map((s) => ({ name: s.name, url: url(s.name), website: s.site, reviewCount: 90, category: s.cat, phone: "" }));
    },
    async place(u) {
      calls.push("place");
      const s = shops.find((x) => url(x.name) === u)!;
      return { name: s.name, url: `${u}?hl=en`, category: s.cat, address: "100 Main St, Austin, TX 78701, United States",
        phone: `(512) 555-01${String(shops.indexOf(s)).padStart(2, "0")}`, website: s.site, reviewCount: 90, hoursLabel: "", closed: "" };
    },
    async reviews() {
      calls.push("reviews");
      // 12 recent reviews, then an old one: impossible to see with the API's 5-review limit.
      return [...Array.from({ length: 12 }, (_, i) => ({ date: `${i + 1} days ago`, text: `Great ${i}` })), { date: "8 months ago", text: "old" }];
    },
    renderGet: Object.assign(async (u: string) => {
      const s = shops.find((x) => u.startsWith(x.site));
      return s ? { html: `<html lang="en">${s.html}</html>`, finalUrl: s.site + "/", requests: s.req ? [s.req] : [] } : null;
    }, { label: "chromium render" as const }) as PageGetter,
    fetch: async () => res({ results: [] }),
    async close() {},
  };
  return { br, calls };
}

const hubspotOnly: FetchFn = async (u) => {
  if (u.includes("/crm/v3/properties/")) return res({ results: [] });
  if (u.endsWith("/search")) return res({ results: [] });
  return res("nope", 404);
};

function opts(dir: string, extra: Partial<Parameters<typeof run>[1]>): Parameters<typeof run>[1] {
  return {
    browser: null,
    today: "2026-12-20", mix: { Electrical: 1, Plumbing: 1, HVAC: 1 }, mixLabel: "Even split",
    dataDir: join(dir, "data"), outRoot: join(dir, "out"), env: { HUBSPOT_TOKEN: "h" } as Record<string, string>,
    fetchFn: hubspotOnly, useBbb: true, skipHubSpot: false, metrosPerRound: 1, maxRounds: 1, log: () => {}, ...extra,
  };
}

test("end to end in Chromium mode: no Maps key, full review counts, rendered tool detection", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ztc-"));
  const { br, calls } = fakeBrowser();
  const r = await run({ ...cfg, target: 3 }, opts(dir, { browser: br }));
  assert.ok(r.ok, r.summary);
  assert.match(r.summary, /Lead source: Google Maps in Chromium/);
  const rows = readCsv(join(dir, "out", "2026-12-20", "ZT_leads_2026-12-20_import.csv"));
  assert.deepEqual(rows.map((x) => x["Company name"]).sort(), ["Carter Electric", "Cool Breeze Air", "Hooper Plumbing"]);
  const carter = rows.find((x) => x["Company name"] === "Carter Electric")!;
  assert.equal(carter["Recent Reviews (60d)"], "12", "counts past Google's 5-review API cap, no '+' because an old review was reached");
  assert.equal(carter["Using competitor's product"], "House call pro");
  assert.match(carter["Intent Proof URL"], /google\.com\/maps\/place\//);
  assert.ok(!calls.filter((c) => c === "reviews").length || calls.indexOf("reviews") > calls.indexOf("place"));
  assert.equal(calls.filter((c) => c === "reviews").length, 3, "roofer is rejected before its reviews are opened");
});

test("Chromium mode: a Google human check stops Maps for the run, with no paid fallback", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ztc-"));
  const { br, calls } = fakeBrowser({ blockSearch: true });
  const seen: string[] = [];
  const r = await run({ ...cfg, target: 1 }, opts(dir, { browser: br, mix: { Electrical: 1, Plumbing: 0, HVAC: 0 }, fetchFn: async (u, i) => { seen.push(u); return hubspotOnly(u, i); } }));
  assert.equal(r.ok, false);
  assert.match(r.summary, /human check; Maps browsing stopped for this run \(not bypassed\)/);
  assert.equal(calls.filter((c) => c.startsWith("search")).length, 1, "no further Maps searches after the block");
  assert.ok(!seen.some((u) => /googleapis/.test(u)), "never calls a paid Google API");
});

test("no Chromium session fails clearly", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ztc-"));
  const r = await run(cfg, opts(dir, { browser: null }));
  assert.equal(r.ok, false);
  assert.match(r.summary, /Chromium is not running/);
});

// ------------------------------------------------------------ real Chromium against local pages

function hasPlaywright(): boolean {
  const req = createRequire(import.meta.url);
  for (const n of ["playwright-core", "playwright"]) { try { req.resolve(n); return true; } catch { /* next */ } }
  return false;
}

const SEARCH_PAGE = `<!doctype html><html><body><div role="feed" style="height:200px;overflow-y:auto">
${["Carter Electric", "Volt Bros"].map((n, i) => `<div role="article" style="height:150px"><a class="hfpxzc" aria-label="${n}" href="/maps/place/${encodeURIComponent(n)}/data=!4m2!3m1!1s0x${i + 1}:0x9"></a>
<div>${n}</div><span aria-label="4.8 stars 1,204 Reviews"></span><div>Electrician · 100 Main St</div><div>(512) 555-010${i}</div>
<a data-value="Website" href="https://${n.split(" ")[0].toLowerCase()}.example/">Website</a></div>`).join("")}
<div>You've reached the end of the list.</div></div></body></html>`;

const reviewsHtml = [
  ...Array.from({ length: 9 }, (_, i) => [`${i + 1} days ago`, `Fixed our panel ${i}`]),
  ["3 weeks ago", "Quick and clean"], ["5 months ago", "Older review"],
].map(([d, t], i) => `<div class="jftiEf" data-review-id="r${i}" style="height:80px"><span class="rsqaWe">${d}</span><span class="wiI7pd">${t}</span>${i === 0
  ? `<button aria-label="See more" onclick="this.previousElementSibling.textContent += ' They texted me the invoice from Housecall Pro.'">More</button><div class="CDe7pd"><span>Response from the owner 1 day ago</span><div class="wiI7pd">Thanks for trusting us! - Jane Carter, Owner</div></div>` : ""}</div>`).join("");

const PLACE_PAGE = `<!doctype html><html><body>
<h1>Carter Electric</h1><button jsaction="pane.category">Electrician</button>
<span aria-label="1,204 reviews"></span>
<button data-item-id="address" aria-label="Address: 100 Main St, Austin, TX 78701"></button>
<button data-item-id="phone:tel:5125550100" aria-label="Phone: (512) 555-0100"></button>
<a data-item-id="authority" href="https://carter.example/">carter.example</a>
<div aria-label="Monday, 7 AM to 7 PM; Tuesday, 7 AM to 7 PM; Wednesday, 7 AM to 7 PM; Thursday, 7 AM to 7 PM; Friday, 7 AM to 7 PM; Saturday, Closed; Sunday, Closed"></div>
<button role="tab" aria-label="Reviews for Carter Electric" onclick="document.getElementById('pane').style.display='block'">Reviews</button>
<div id="pane" style="display:none;height:200px;overflow-y:auto">
  <button aria-label="Sort reviews" onclick="document.getElementById('menu').style.display='block'">Sort</button>
  <div id="menu" style="display:none"><div role="menuitemradio" onclick="document.getElementById('list').innerHTML=window.NEWEST;this.parentElement.style.display='none'">Newest</div></div>
  <div id="list"><div class="jftiEf" data-review-id="x"><span class="rsqaWe">2 years ago</span><span class="wiI7pd">Most relevant first</span></div></div>
</div>
<script>window.NEWEST = ${JSON.stringify(reviewsHtml)};</script></body></html>`;

const SITE_PAGE = `<!doctype html><html lang="en"><body>Residential electrician. <a href="/about">About us</a>
<script>setTimeout(() => { const s = document.createElement('script'); s.src = '/vendor/scheduleengine/loader.js'; document.body.appendChild(s); }, 50);</script></body></html>`;

test("real Chromium: reads a Maps-like search, place page, newest reviews and a JS-injected widget", { skip: !hasPlaywright() && "Playwright not installed" }, async () => {
  const server = createServer((req, rsp) => {
    const u = req.url ?? "/";
    const send = (body: string, type = "text/html; charset=utf-8") => { rsp.writeHead(200, { "Content-Type": type }); rsp.end(body); };
    if (u.startsWith("/maps/search/")) return send(SEARCH_PAGE);
    if (u.startsWith("/maps/place/")) return send(PLACE_PAGE);
    if (u.startsWith("/vendor/")) return send("/* widget */", "application/javascript");
    if (u.startsWith("/site/about")) return send("<html><body>Jane Carter, Owner.</body></html>");
    if (u.startsWith("/site")) return send(SITE_PAGE);
    if (u.startsWith("/sorry")) return send("Our systems have detected unusual traffic");
    rsp.writeHead(404); rsp.end();
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const br = await openChromium({ ...cfg, browser: { pauseMs: 0, maxResultsPerSearch: 60, maxReviews: 40, navTimeoutMs: 10_000 } }, {}, { mapsBase: `${base}/maps` });
  try {
    const cards = await br.search("electrician", "Austin", "TX");
    assert.deepEqual(cards.map((c) => [c.name, c.website, c.reviewCount, c.category, c.phone]), [
      ["Carter Electric", "https://carter.example/", 1204, "Electrician", "(512) 555-0100"],
      ["Volt Bros", "https://volt.example/", 1204, "Electrician", "(512) 555-0101"],
    ]);
    const p = (await br.place(cards[0].url))!;
    assert.equal(p.address, "100 Main St, Austin, TX 78701");
    assert.equal(p.phone, "(512) 555-0100");
    assert.equal(p.website, "https://carter.example/");
    assert.equal(p.reviewCount, 1204);
    assert.equal(open24FromLabel(p.hoursLabel), "No");
    const revs = await br.reviews(cards[0].url);
    assert.equal(revs[0].text, "Fixed our panel 0 They texted me the invoice from Housecall Pro.", "sorted by Newest, 'More' expanded");
    assert.equal(revs[0].reply, "Thanks for trusting us! - Jane Carter, Owner", "owner reply kept apart from the review");
    assert.equal(revs.length, 11);

    const page = (await br.renderGet(`${base}/site`))!;
    assert.ok(page.requests.some((u) => u.includes("scheduleengine")), "script added by JavaScript is seen");

    const l = blankLead(); l.website = `${base}/site`; l.domain = "127.0.0.1";
    await scanWebsite(l, cfg, async () => res("", 404), br.renderGet);
    assert.equal(l.competitor, "Service Titan");
    assert.equal(l.siteFetched, "chromium render");

    const blocked = await openChromium({ ...cfg, browser: { pauseMs: 0, maxResultsPerSearch: 5, maxReviews: 5, navTimeoutMs: 10_000 } }, {}, { mapsBase: `${base}/sorry` });
    try { await assert.rejects(blocked.search("plumber", "Austin", "TX"), MapsBlockedError); }
    finally { await blocked.close(); }
  } finally {
    await br.close();
    server.close();
  }
});

// ------------------------------------------------------------ output improvements

test("reviews: a named tool confirms the competitor, billing words become a note", async () => {
  const { reviewSignals } = await import("../src/sources/maps.ts");
  const l = blankLead();
  l.mapsUrl = "https://www.google.com/maps/place/X/data=!1s0x1:0x2";
  l.reviews = [
    { date: "2026-12-10", text: "Showed up on time. They texted me the invoice right after, super easy." },
    { date: "2026-12-01", text: "I got a reminder from Jobber the day before. Great work on the water heater." },
  ];
  l.softwareVerify = "Ask on Call";
  reviewSignals(l);
  assert.equal(l.competitor, "Jobber");
  assert.equal(l.softwareVerify, "Confirmed");
  assert.equal(l.competitorProof, l.mapsUrl);
  assert.ok(l.notes.some((n) => /Billing in review 2026-12-10: ".*texted me the invoice/.test(n)));
  const m = blankLead();
  m.reviews = [{ date: "2026-12-10", text: "Johnny did a great job" }];
  reviewSignals(m);
  assert.equal(m.competitor, "", "a first name containing 'job' is not Jobber");
});

test("owner replies signed with name + title become decision-makers; unsigned ones don't", async () => {
  const { ownerReplyPersonas } = await import("../src/sources/maps.ts");
  const l = blankLead();
  l.mapsUrl = "https://www.google.com/maps/place/X";
  l.reviews = [
    { date: "2026-12-10", text: "Great", reply: "Thank you so much! We appreciate you. - Mike Reyes, Owner" },
    { date: "2026-12-09", text: "Good", reply: "Thanks! The Team" },
    { date: "2026-12-08", text: "Fine", reply: "Thanks again - Mike Reyes, Owner" },
  ];
  assert.equal(ownerReplyPersonas(l, cfg), 1);
  assert.deepEqual(l.personas.map((p) => `${p.firstName} ${p.lastName}|${p.title}|${p.source}|${p.sourceUrl}`),
    ["Mike|Reyes|Owner|Google owner reply|https://www.google.com/maps/place/X".replace("Mike|Reyes", "Mike Reyes")]);
});

test("website: unlinked /about-us is tried when the linked pages name no decision-maker", async () => {
  const l = blankLead();
  l.website = "https://quiet.example"; l.domain = "quiet.example";
  const tried: string[] = [];
  const getter = Object.assign(async (u: string) => {
    tried.push(new URL(u).pathname);
    if (u.endsWith("/about-us")) return { html: "<p>Founded by Ana Silva, President.</p>", finalUrl: u, requests: [] };
    if (new URL(u).pathname === "/") return { html: "<html>Residential plumbing</html>", finalUrl: "https://quiet.example/", requests: [] };
    return null;
  }, { label: "chromium render" as const }) as PageGetter;
  await scanWebsite(l, cfg, async () => res("", 404), getter);
  assert.deepEqual(l.personas.map((p) => `${p.firstName} ${p.lastName} ${p.title}`), ["Ana Silva President"]);
  assert.deepEqual(tried, ["/", "/about", "/about-us"], "stops once someone is found");
});

test("Chromium mode: obvious rejects are decided from the result card, without opening the place page", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ztc-"));
  const { br, calls } = fakeBrowser();
  const r = await run({ ...cfg, target: 3 }, opts(dir, { browser: br }));
  assert.match(r.summary, /Page visits saved: 1 /);
  assert.equal(calls.filter((c) => c === "place").length, 3, "the roofer's page is never opened");
});

test("team list: a shop a teammate already sourced is skipped before its page is opened", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ztc-"));
  const { br, calls } = fakeBrowser();
  const r = await run({ ...cfg, target: 2 }, opts(dir, { browser: br, teamSkip: new Set(["carter.example"]), mix: { Electrical: 0, Plumbing: 1, HVAC: 1 } }));
  assert.match(r.summary, /Team: 1 shops skipped because a teammate already sourced them \(1 on the team list\)/);
  assert.ok(!r.leads.some((l) => l.domain === "carter.example"));
  assert.equal(calls.filter((c) => c === "place").length, 2);
});
