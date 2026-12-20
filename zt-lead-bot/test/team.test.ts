import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { FetchFn } from "../src/types.ts";
import { blankLead } from "../src/types.ts";
import { teamFromEnv, fetchTeamSkip, uploadRun, settledDomains, uploadCheck, encodeSetupCode, decodeSetupCode } from "../src/team.ts";

/** Stand-in for the team app's /api/bot routes, same contract. */
async function fakeTeamApp(key: string) {
  const runs: any[] = [];
  const checks: any[] = [];
  const server = createServer(async (req, res) => {
    const send = (code: number, body: unknown) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
    if (req.headers.authorization !== `Bearer ${key}`) return send(401, { error: "Bad or missing team key (ZT_TEAM_KEY)" });
    let raw = "";
    for await (const c of req) raw += c;
    if (req.method === "GET" && req.url === "/api/bot/team-skip") return send(200, { domains: [...new Set(runs.flatMap((r) => r.teamSkip))], runs: runs.length });
    if (req.method === "POST" && req.url === "/api/bot/runs") { const b = JSON.parse(raw); runs.push(b); return send(200, { id: `${b.date}/x-1`, leads: b.leads.length }); }
    if (req.method === "POST" && req.url === "/api/bot/checks") { checks.push(JSON.parse(raw)); return send(200, { id: "c" }); }
    send(404, { error: "nope" });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, runs, checks, close: () => server.close() };
}

test("team settings: off, half set up (clear error), or complete", () => {
  assert.equal(teamFromEnv({}), null);
  assert.throws(() => teamFromEnv({ ZT_TEAM_URL: "https://t.example", ZT_TEAM_KEY: "k" }), /add ZT_SDR_NAME/);
  assert.deepEqual(teamFromEnv({ ZT_TEAM_URL: "https://t.example/", ZT_TEAM_KEY: "k", ZT_SDR_NAME: "Abin" }), { url: "https://t.example", key: "k", sdr: "Abin" });
});

test("team setup code: round-trips, fills in URL and key, and bad codes get a clear message", () => {
  const code = encodeSetupCode("https://team.example/", "k3y");
  assert.match(code, /^ZT1\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeSetupCode(` ${code} `), { url: "https://team.example", key: "k3y" });
  assert.deepEqual(teamFromEnv({ ZT_SETUP_CODE: code, ZT_SDR_NAME: "Abin" }), { url: "https://team.example", key: "k3y", sdr: "Abin" });
  // An explicit URL and key still win over the code.
  assert.equal(teamFromEnv({ ZT_SETUP_CODE: code, ZT_TEAM_URL: "https://other.example", ZT_TEAM_KEY: "x", ZT_SDR_NAME: "A" })!.url, "https://other.example");
  assert.throws(() => teamFromEnv({ ZT_SETUP_CODE: code }), /add ZT_SDR_NAME/);
  assert.throws(() => decodeSetupCode("hello"), /should start with "ZT1\."/);
  assert.throws(() => decodeSetupCode("ZT1.bm9wZQ"), /damaged/);
});

test("upload shares a deduped run; the next teammate gets its domains to skip; backlog stays open", async () => {
  const app = await fakeTeamApp("secret");
  const fetchFn = globalThis.fetch as unknown as FetchFn;
  try {
    const out = join(mkdtempSync(join(tmpdir(), "ztt-")), "2026-12-20");
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "ZT_leads_2026-12-20_import.csv"), "Company name,Company Domain Name\nCarter Electric,carter.example\n");
    writeFileSync(join(out, "ZT_contacts_2026-12-20_import.csv"), "First Name,Email\nJohn,office@carter.example\n");
    writeFileSync(join(out, "ZT_rejects_2026-12-20.csv"), "Company,Domain,Status\n");
    writeFileSync(join(out, "ZT_leads_2026-12-20.xlsx"), Buffer.from([0x50, 0x4b, 3, 4]));
    writeFileSync(join(out, "summary.txt"), "ZT leads 2026-12-20\n");
    const leads = [
      { ...blankLead(), domain: "carter.example", status: "New" as const },
      { ...blankLead(), domain: "roof.example", status: "Rejected" as const },
      { ...blankLead(), domain: "known.example", status: "Void" as const },
      { ...blankLead(), domain: "spare.example", status: "Backlog" as const },
    ];
    const abin = { url: app.url, key: "secret", sdr: "Abin" };
    const r = await uploadRun(abin, fetchFn, out, "2026-12-20", true, settledDomains(leads));
    assert.equal(r.leads, 1);
    const sent = app.runs[0];
    assert.equal(sent.sdr, "Abin");
    assert.equal(sent.deduped, true);
    assert.deepEqual(sent.leads, [{ "Company name": "Carter Electric", "Company Domain Name": "carter.example" }]);
    assert.deepEqual(sent.files.map((f: any) => f.name).sort(), ["ZT_contacts_2026-12-20_import.csv", "ZT_leads_2026-12-20.xlsx", "ZT_leads_2026-12-20_import.csv", "ZT_rejects_2026-12-20.csv", "summary.txt"]);

    const skip = await fetchTeamSkip({ ...abin, sdr: "Priya" }, fetchFn);
    assert.deepEqual([...skip].sort(), ["carter.example", "known.example", "roof.example"], "backlog (spare.example) is not blocked");

    await uploadCheck(abin, fetchFn, { ok: true, caught: 4, total: 4, text: "PASS" });
    assert.equal(app.checks[0].sdr, "Abin");

    await assert.rejects(fetchTeamSkip({ ...abin, key: "wrong" }, fetchFn), /HTTP 401: Bad or missing team key/);
    writeFileSync(join(out, "ZT_leads_2026-12-20_NOT_DEDUPED.xlsx"), "x");
    await assert.rejects(uploadRun(abin, fetchFn, out, "2026-12-20", true, []), /not deduped/);
  } finally {
    app.close();
  }
});
