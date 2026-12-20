import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyDue, localDate, rpc, fetchRemote } from "../src/agent.ts";

test("daily run: due from ZT_RUN_AT, once per day, never when off", () => {
  const at = (h: number, m: number) => new Date(2026, 11, 21, h, m);
  assert.equal(dailyDue({}, at(7, 0), "07:30"), false);
  assert.equal(dailyDue({}, at(7, 30), "07:30"), true);
  assert.equal(dailyDue({}, at(15, 0), "07:30"), true, "computer turned on late: run straight away");
  assert.equal(dailyDue({ lastRunDate: localDate(at(9, 0)) }, at(15, 0), "07:30"), false, "already ran today (daily or Run now)");
  assert.equal(dailyDue({ lastRunDate: "2026-12-20" }, at(8, 0), "07:30"), true);
  assert.equal(dailyDue({}, at(23, 0), "off"), false);
  assert.equal(dailyDue({}, at(7, 31), "nonsense"), true, "bad value falls back to 07:30");
});

test("rpc posts the arguments with the public key and surfaces database errors", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const ok = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify({ run: "abc" })); }) as unknown as typeof fetch;
  const res = await rpc({ url: "https://x.supabase.co/", key: "pk" }, "zt_agent_poll", { p_key: "k" }, ok);
  assert.deepEqual(res, { run: "abc" });
  assert.equal(calls[0].url, "https://x.supabase.co/rest/v1/rpc/zt_agent_poll");
  assert.equal((calls[0].init.headers as Record<string, string>).apikey, "pk");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { p_key: "k" });
  const bad = (async () => new Response(JSON.stringify({ message: "bad team key" }), { status: 400 })) as unknown as typeof fetch;
  await assert.rejects(rpc({ url: "https://x", key: "pk" }, "zt_status", {}, bad), /bad team key/);
});

test("fetchRemote reads the team app config with the team key", async () => {
  let auth = "";
  const f = (async (_u: string, init: RequestInit) => { auth = (init.headers as Record<string, string>).Authorization; return new Response(JSON.stringify({ supabaseUrl: "https://s", supabaseKey: "pk" })); }) as unknown as typeof fetch;
  assert.deepEqual(await fetchRemote({ url: "https://app", key: "team", sdr: "A" }, f), { url: "https://s", key: "pk" });
  assert.equal(auth, "Bearer team");
});
