import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, cpSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runPipeline } from "../src/pipeline.ts";
import { readCsv } from "../src/csv.ts";
import { MASTER_LIST_HEADER } from "../src/output.ts";
import type { Config } from "../src/types.ts";
import type { FetchFn } from "../src/connectors/apollo.ts";

const cfg: Config = JSON.parse(readFileSync(new URL("../config/sourcing.config.json", import.meta.url), "utf8"));
const FIX = new URL("../fixtures/", import.meta.url).pathname;

function workspace() {
  const dir = mkdtempSync(join(tmpdir(), "scbot-"));
  cpSync(join(FIX, "history"), join(dir, "history"), { recursive: true });
  return dir;
}

function baseOpts(dir: string) {
  return {
    week: "2026-W51", inboxDir: join(FIX, "week-sample"), historyDir: join(dir, "history"), outDir: join(dir, "out"),
    enrich: false, push: false, record: false, today: "2026-12-20", env: {} as Record<string, string>,
  };
}

test("dry run on the sample week produces the expected book", async () => {
  const dir = workspace();
  const r = await runPipeline(cfg, baseOpts(dir));
  const brands = r.accounts.map((a) => a.brand).sort();
  assert.deepEqual(brands, [
    "Copperpot Kitchen Co", "Fernleaf Botanics", "Glowbar Skin", "Hearthstone Home",
    "Lumen Lash", "Nordic Nibbles", "Summit Trail Gear",
  ]);
  const rejected = new Map(r.rejects.map((x) => [x.brand, x.reason]));
  assert.match(rejected.get("Big Brand Basics")!, /Amazon/);
  assert.match(rejected.get("Topline Vitamins")!, /BSR 12/);
  assert.match(rejected.get("Velvet Root")!, /proof/);
  assert.match(rejected.get("Brightshelf Marketing Agency")!, /agency/);
  assert.match(rejected.get("Pawsome Pantry")!, /Already worked/);

  const copperpot = r.accounts.find((a) => a.brand === "Copperpot Kitchen Co")!;
  assert.equal(copperpot.lane, "HIGH_INTENT");
  assert.equal(copperpot.suppression, "Re-engage");

  const fern = r.accounts.find((a) => a.brand === "Fernleaf Botanics")!;
  assert.ok(!fern.contacts.some((c) => c.email === "maya@fernleafbotanics.example"), "unsubscribed contact removed");

  const rows = readCsv(join(dir, "out", "master_list.csv"));
  assert.deepEqual(Object.keys(rows[0]), MASTER_LIST_HEADER);
  assert.equal(r.stats.creditsSpent, 0);
  assert.ok(r.stats.creditsPlanned > 0);
});

test("enrich + push + record with mocked Apollo and Zoho", async () => {
  const dir = workspace();
  const calls: string[] = [];
  let n = 0;
  const fetchFn: FetchFn = async (url, init) => {
    calls.push(`${init.method} ${url.split("?")[0]}`);
    const json = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body });
    if (url.includes("mixed_companies")) {
      const name: string = JSON.parse(init.body!).q_organization_name;
      if (name === "Nordic Nibbles") return json({ organizations: [] });
      const d = name.toLowerCase().replace(/[^a-z]/g, "") + ".example";
      return json({ organizations: [{ primary_domain: d, website_url: `https://${d}` }] });
    }
    if (url.includes("mixed_people")) {
      return json({ people: [{ id: `p${++n}`, first_name: "Alex", last_name: `Doe${n}`, title: "Founder" }, { id: `p${++n}`, first_name: "Sam", last_name: `Roe${n}`, title: "Head of E-commerce" }] });
    }
    if (url.includes("people/match")) {
      const id = JSON.parse(init.body!).id;
      return json({ person: { first_name: "Alex", last_name: id, title: "Founder", email: `${id}@brand.example` } });
    }
    if (url.includes("oauth/v2/token")) return json({ access_token: "tok" });
    if (url.includes("/search")) return url.includes("copperpot") ? json({ data: [{ id: "z1" }] }) : { ok: true, status: 204, json: async () => ({}) };
    if (url.includes("/crm/v6/")) return json({ data: [{ status: "success" }] });
    throw new Error(`unexpected ${url}`);
  };
  const opts = {
    ...baseOpts(dir), enrich: true, push: true, record: true, fetchFn,
    env: { APOLLO_API_KEY: "k", ZOHO_CLIENT_ID: "c", ZOHO_CLIENT_SECRET: "s", ZOHO_REFRESH_TOKEN: "r" },
  };
  const r = await runPipeline(cfg, opts);
  // Nordic Nibbles' website can't be resolved, so its 2 reserved credits are not spent.
  assert.equal(r.stats.creditsSpent, r.stats.creditsPlanned - 2);
  assert.ok(r.stats.enrichErrors.some((e) => e.startsWith("Nordic Nibbles: website not found")));
  const lumen = r.accounts.find((a) => a.brand === "Lumen Lash")!;
  assert.equal(lumen.domain, "lumenlash.example");
  assert.ok(lumen.contacts.every((c) => c.email.endsWith("@brand.example")));
  assert.equal(calls.filter((c) => c.includes("people/match")).length, r.stats.creditsSpent, "one reveal call per credit");
  assert.equal(r.stats.push!.updated, 1, "Copperpot matched by domain -> update");
  assert.equal(r.stats.push!.created, r.accounts.length - 1);
  assert.ok(r.accounts.every((a) => a.pushedToCrm));

  const ledger = readCsv(join(dir, "history", "credit_ledger.csv"));
  const thisWeek = ledger.filter((l) => l.week === "2026-W51").reduce((s, l) => s + Number(l.credits), 0);
  assert.equal(thisWeek, 40 + r.stats.creditsSpent);

  // Second run the same week: everything just delivered is now history -> nothing repeats.
  const again = await runPipeline(cfg, { ...opts, enrich: false, push: false, record: false });
  const repeats = again.accounts.filter((a) => a.suppression !== "Re-engage");
  assert.equal(repeats.length, 0, "delivered accounts are not sourced twice");
});

test("missing keys never call the network", async () => {
  const dir = workspace();
  const fetchFn: FetchFn = async () => { throw new Error("network must not be called"); };
  const r = await runPipeline(cfg, { ...baseOpts(dir), enrich: true, push: true, fetchFn });
  assert.ok(r.stats.enrichErrors.some((e) => e.includes("APOLLO_API_KEY")));
  assert.ok(r.stats.enrichErrors.some((e) => e.includes("Zoho credentials")));
});
