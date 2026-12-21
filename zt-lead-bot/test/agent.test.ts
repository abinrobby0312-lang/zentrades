import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyDue, nextRunText, localDate, rpc, fetchRemote, parseProgress, logTail, stallTick, parseHardwareId, machineId } from "../src/agent.ts";

test("daily run: due from ZT_RUN_AT, once per day, never when off", () => {
  const at = (h: number, m: number) => new Date(2026, 11, 21, h, m);
  assert.equal(dailyDue({}, at(7, 0), "07:30"), false);
  assert.equal(dailyDue({}, at(7, 30), "07:30"), true);
  assert.equal(dailyDue({}, at(15, 0), "07:30"), true, "computer turned on late: run straight away");
  assert.equal(dailyDue({ lastRunDate: localDate(at(9, 0)) }, at(15, 0), "07:30"), false, "already ran today (daily or Run now)");
  assert.equal(dailyDue({ lastRunDate: "2026-12-20" }, at(8, 0), "07:30"), true);
  assert.equal(dailyDue({}, at(23, 0), "off"), false);
  assert.equal(dailyDue({}, at(23, 0)), false, "default: Run now only");
  assert.equal(dailyDue({}, at(23, 0), ""), false);
  assert.equal(nextRunText({}), "Ready: waiting for Run now");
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

test("progress: the last PROGRESS line feeds the page's bar; the log tail leaves those lines out", () => {
  const log = [
    "=== run started by the agent ===",
    "PROGRESS 4% · 0/50 leads · round 1: searching Maps for plumbing in Austin, TX (1/12)",
    "Maps: 18 results",
    "PROGRESS 37% · 12/50 leads · round 1: checking Acme Plumbing (9/40)",
    "",
  ].join("\n");
  assert.deepEqual(parseProgress(log), { pct: 37, step: "12/50 leads · round 1: checking Acme Plumbing (9/40)" });
  assert.equal(parseProgress("no progress yet"), null);
  assert.equal(logTail(log), "=== run started by the agent ===\nMaps: 18 results");
  assert.equal(logTail("a\nb\nc", 2), "b\nc");
});

test("stall check: stops only after the limit of awake ticks without log growth", () => {
  const s = { size: 100, quiet: 0 };
  assert.equal(stallTick(s, 100, true, 3), false);
  assert.equal(stallTick(s, 100, false, 3), false, "the computer slept: doesn't count");
  assert.equal(stallTick(s, 100, true, 3), false);
  assert.equal(stallTick(s, 120, true, 3), false, "log grew: count starts over");
  assert.equal(s.quiet, 0);
  stallTick(s, 120, true, 3); stallTick(s, 120, true, 3);
  assert.equal(stallTick(s, 120, true, 3), true);
});

test("machine ID: read from the OS's hardware ID, hashed, stable across calls", async () => {
  assert.equal(parseHardwareId("darwin", '  | "IOPlatformSerialNumber" = "C02XYZ"\n  | "IOPlatformUUID" = "564D1234-ABCD-11EE-9F00-0A1B2C3D4E5F"\n'), "564D1234-ABCD-11EE-9F00-0A1B2C3D4E5F");
  assert.equal(parseHardwareId("win32", "\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Cryptography\r\n    MachineGuid    REG_SZ    3f2a9c1e-7b4d-4e8a-9c2f-1a2b3c4d5e6f\r\n"), "3f2a9c1e-7b4d-4e8a-9c2f-1a2b3c4d5e6f");
  assert.equal(parseHardwareId("linux", "0123456789abcdef0123456789abcdef\n"), "0123456789abcdef0123456789abcdef");
  assert.equal(parseHardwareId("darwin", ""), "");
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(`${tmpdir()}/zt-mid-`);
  const a = machineId(dir);
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.equal(machineId(dir), a);
});
