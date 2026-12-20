import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCsv, toCsv } from "../src/csv.ts";
import { brandKey, domainOf, parseRevenue, yn, normalizeCountry, matchCategory } from "../src/normalize.ts";
import { qualify } from "../src/qualify.ts";
import { buildHistory, applyHistory, dedupeAcrossLanes } from "../src/dedupe.ts";
import { scoreAccount } from "../src/score.ts";
import { allocate, countryBudget, creditsNeeded } from "../src/budget.ts";
import { signalScore, signalType } from "../src/lanes/highIntent.ts";
import { blankAccount, type Account, type Config, type Rejection } from "../src/types.ts";

const cfg: Config = JSON.parse(readFileSync(new URL("../config/sourcing.config.json", import.meta.url), "utf8"));

function acct(over: Partial<Account> = {}): Account {
  return Object.assign(blankAccount("D2C", "D2C"), {
    brand: "Acme Goods", domain: "acme.example", country: "US", category: "Home & Kitchen",
    revenueUsd: 5e6, revenueLabel: "$5M", employees: 20,
  }, over);
}

test("csv: quotes, embedded commas/newlines, BOM, round trip", () => {
  const rows = parseCsv('\uFEFFa,b\n"x, y","line1\nline2"\n"he said ""hi""",2\n');
  assert.deepEqual(rows, [{ a: "x, y", b: "line1\nline2" }, { a: 'he said "hi"', b: "2" }]);
  assert.deepEqual(parseCsv(toCsv(["a", "b"], [["x, y", 'q"q']])), [{ a: "x, y", b: 'q"q' }]);
});

test("normalize helpers", () => {
  assert.equal(domainOf("https://www.Fern.example/shop?x=1"), "fern.example");
  assert.equal(domainOf("jo@tiny.example"), "tiny.example");
  assert.equal(domainOf("https://www.amazon.com/stores/x"), "");
  assert.equal(brandKey("Copperpot Kitchen Co."), brandKey("copperpot kitchen"));
  assert.equal(parseRevenue("$5M-$10M"), 5_000_000);
  assert.equal(parseRevenue("$3,176,000.00"), 3_176_000);
  assert.equal(parseRevenue("51.7M"), 51_700_000);
  assert.equal(parseRevenue(""), null);
  assert.equal(yn("Premium"), "Y");
  assert.equal(yn("No"), "N");
  assert.equal(normalizeCountry("United Kingdom"), "UK");
  assert.equal(matchCategory("Grocery", cfg.categories), "Grocery & Gourmet Food");
  assert.equal(matchCategory("Automotive", cfg.categories), "");
});

test("qualify drops out-of-ICP accounts with a reason", () => {
  const rejects: Rejection[] = [];
  const kept = qualify([
    acct(),
    acct({ brand: "Tiny", domain: "tiny.example", revenueUsd: 2e5, revenueLabel: "$200K" }),
    acct({ brand: "Growth Agency", domain: "ga.example" }),
    acct({ brand: "Frenchco", domain: "fr.example", country: "FR" }),
    acct({ brand: "Carparts", domain: "cp.example", category: "" }),
    acct({ brand: "Amazon Basics", domain: "" }),
  ], cfg, rejects);
  assert.deepEqual(kept.map((a) => a.brand), ["Acme Goods"]);
  assert.equal(rejects.length, 5);
});

test("history: suppression and re-engagement rules", () => {
  const h = buildHistory(
    [{ "Brand Name": "Old Friend", Website: "old.example" }],
    [{ Email: "gone@acme.example" }, { Domain: "blocked.example" }],
  );
  const rejects: Rejection[] = [];
  const withContacts = acct({
    contacts: [
      { firstName: "A", lastName: "B", title: "CEO", email: "gone@acme.example", phone: "", linkedIn: "" },
      { firstName: "C", lastName: "D", title: "CMO", email: "c@acme.example", phone: "", linkedIn: "" },
    ],
  });
  const strong = acct({
    brand: "Old Friend", domain: "old.example",
    signals: [
      { type: "hiring", note: "x", url: "u1" }, { type: "ad-spend", note: "y", url: "u2" }, { type: "rebrand", note: "z", url: "u3" },
    ],
  });
  const weak = acct({ brand: "Old Friend Two", domain: "old.example" });
  const blocked = acct({ brand: "Blocked", domain: "blocked.example" });
  const kept = applyHistory([withContacts, strong, weak, blocked], h, cfg, rejects);
  assert.deepEqual(kept.map((a) => a.brand), ["Acme Goods", "Old Friend"]);
  assert.equal(withContacts.contacts.length, 1);
  assert.equal(strong.suppression, "Re-engage");
  assert.deepEqual(rejects.map((r) => r.brand), ["Old Friend Two", "Blocked"]);
});

test("cross-lane dedupe keeps the higher-priority lane and merges data", () => {
  const d2c = acct({ referenceAsin: "" , contacts: [{ firstName: "Z", lastName: "", title: "", email: "z@acme.example", phone: "", linkedIn: "" }] });
  const bsr = Object.assign(acct({ referenceAsin: "B0X", bsr: 80 }), { lane: "BSR", tag: "BSR 50" }) as Account;
  const out = dedupeAcrossLanes([d2c, bsr]);
  assert.equal(out.length, 1);
  assert.equal(out[0].lane, "BSR");
  assert.equal(out[0].contacts.length, 1);
  assert.ok(out[0].notes.includes("Also found via D2C"));
});

test("signals: proof URL required, types counted once, capped at 30", () => {
  assert.equal(signalType("Hiring an Amazon manager"), "hiring");
  assert.equal(signalScore([{ type: "hiring", note: "", url: "" }]), 0);
  assert.equal(signalScore([{ type: "hiring", note: "", url: "a" }, { type: "hiring", note: "", url: "b" }]), 10);
  const all = (["hiring", "ad-spend", "rebrand", "expansion", "funding"] as const).map((type) => ({ type, note: "", url: "u" }));
  assert.equal(signalScore(all), 30);
});

test("score: tiers and founder review", () => {
  const a = acct({
    amazonPresence: "Y", aPlusContent: "N", productVideo: "N", brandStore: "N", sponsoredAds: "N",
    signals: [{ type: "hiring", note: "", url: "u" }, { type: "ad-spend", note: "", url: "u" }, { type: "rebrand", note: "", url: "u" }],
  });
  scoreAccount(a, cfg);
  assert.equal(a.score, 40 + 30 + 28);
  assert.equal(a.tier, "Tier 1");
  assert.equal(a.founderReview, true);
  assert.equal(a.enrichmentStage, "Audited");

  const b = acct({ amazonPresence: "Y" });
  scoreAccount(b, cfg);
  assert.equal(b.enrichmentStage, "Needs audit");
  assert.equal(b.tier, "Tier 3");
});

test("budget: weekly cap, country total, lane shares, overflow", () => {
  const ledger = [
    { week: "2026-W51", country: "US", lane: "D2C", credits: 240 },
    { week: "2026-W40", country: "UK", lane: "BSR", credits: 900 },
  ];
  assert.equal(countryBudget("US", "2026-W51", ledger, cfg).available, 10);
  assert.equal(countryBudget("UK", "2026-W51", ledger, cfg).available, 100);
  assert.equal(countryBudget("US", "2026-W52", ledger, cfg).available, 250 - 0);

  const many = Array.from({ length: 10 }, (_, i) => acct({ brand: `B${i}`, domain: `b${i}.example`, score: 100 - i }));
  const budgets = [{ country: "US", weeklyCap: 250, usedThisWeek: 0, usedAllTime: 0, countryTotal: 1000, available: 9 }];
  const grant = allocate(many, budgets, cfg);
  const spent = [...grant.values()].reduce((s, n) => s + n, 0);
  assert.ok(spent <= 9);
  assert.equal(grant.size, 4, "only D2C accounts exist, so overflow funds 4 x 2 credits");
  assert.ok(grant.has(many[0]) && !grant.has(many[9]), "best scores funded first");
  assert.equal(creditsNeeded(acct({ contacts: [{ firstName: "", lastName: "", title: "", email: "x@y", phone: "", linkedIn: "" }] }), cfg), 1);
});
