/**
 * Background agent: started at login by the one-line install (launchd on Mac, a logon task on Windows) and
 * kept running quietly. It
 *  - optionally runs a daily batch: from ZT_RUN_AT (e.g. 07:30; default "off": Run now only), or as soon as the
 *    computer is on after that;
 *  - checks in with the team app every minute, so the Lead Bot page shows this computer as online;
 *  - picks up "Run now" clicks from the Lead Bot page and runs a batch right away.
 * Runs happen on this computer, on its own internet connection, exactly like `bot daily`. Output: out/<date>/,
 * logs/<date>.log. Run-now requests and check-ins go through the team's Supabase database (address and public key
 * from the team app's /api/bot/config); every call carries the team key, which the database checks.
 *   node --experimental-strip-types src/agent.ts [--once]
 */
import { spawn, execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, openSync, closeSync, statSync, readSync, readdirSync } from "node:fs";
import { hostname } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./cli.ts";
import { teamFromEnv, type Team } from "./team.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VERSION = (() => { try { return JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version as string; } catch { return "?"; } })();

export interface Remote { url: string; key: string }
export interface AgentState { lastRunDate?: string; activeRequest?: string }

/** Local date as YYYY-MM-DD (the SDR's own day, not UTC). */
export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The daily run is due once a day, from ZT_RUN_AT on; any run that day (daily or Run now) counts. */
export function dailyDue(state: AgentState, now: Date, runAt = "off"): boolean {
  if (state.lastRunDate === localDate(now) || ["off", ""].includes(runAt.trim().toLowerCase())) return false;
  const m = /^(\d{1,2}):(\d{2})$/.exec(runAt.trim());
  const [h, min] = m ? [Number(m[1]), Number(m[2])] : [7, 30];
  return now.getHours() * 60 + now.getMinutes() >= h * 60 + min;
}

export function nextRunText(state: AgentState, runAt = "off", now = new Date()): string {
  if (["off", ""].includes(runAt.trim().toLowerCase())) return "Ready: waiting for Run now";
  return `Next daily run: ${state.lastRunDate === localDate(now) ? "tomorrow" : "today"} at ${runAt.trim()}`;
}

/** The last "PROGRESS n% · step" line a batch wrote (see run.ts), for the Lead Bot page's progress bar. */
export function parseProgress(text: string): { pct: number; step: string } | null {
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /PROGRESS (\d{1,3})% · (.*)$/.exec(lines[i]);
    if (m) return { pct: Math.min(100, Number(m[1])), step: m[2].trim().slice(0, 200) };
  }
  return null;
}

/** The last few useful log lines (progress lines left out: the bar shows those). */
export function logTail(text: string, n = 12): string {
  return text.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l && !/PROGRESS \d{1,3}% · /.test(l)).slice(-n).join("\n").slice(-4000);
}

/** Stall check, one call per tick: the log has not grown for `limit` ticks the computer was awake for. */
export function stallTick(s: { size: number; quiet: number }, size: number, awake: boolean, limit: number): boolean {
  if (size !== s.size) { s.size = size; s.quiet = 0; return false; }
  if (awake) s.quiet++;
  return s.quiet >= limit;
}

const sh = (cmd: string, args: string[]) => {
  try { return execFileSync(cmd, args, { encoding: "utf8", timeout: 5000, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }); } catch { return ""; }
};

/** The computer's hardware ID, as the OS reports it (Mac: IOPlatformUUID, Windows: MachineGuid, Linux: machine-id). */
export function parseHardwareId(platform: string, out: string): string {
  const m = platform === "darwin" ? /"IOPlatformUUID"\s*=\s*"([^"]+)"/.exec(out)
    : platform === "win32" ? /MachineGuid\s+REG_SZ\s+(\S+)/i.exec(out)
    : /^([0-9a-f]{16,})\s*$/i.exec(out.trim());
  return m ? m[1].trim() : "";
}

/**
 * A stable ID for this computer, so a reinstall or a renamed computer keeps its row (and history) on the Lead Bot page.
 * Hashed: the page never sees the hardware ID itself. Falls back to an ID kept in data/.
 */
export function machineId(dataDir: string): string {
  const raw = process.platform === "darwin" ? parseHardwareId("darwin", sh("/usr/sbin/ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"]))
    : process.platform === "win32" ? parseHardwareId("win32", sh("reg", ["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid"]))
    : (() => { try { return parseHardwareId("linux", readFileSync("/etc/machine-id", "utf8")); } catch { return ""; } })();
  if (raw) return createHash("sha256").update(`zt-machine:${raw}`).digest("hex").slice(0, 32);
  const f = join(dataDir, "machine-id");
  try { return readFileSync(f, "utf8").trim(); } catch { /* first run */ }
  const id = randomUUID().replace(/-/g, "");
  writeFileSync(f, id);
  return id;
}

/** The name people know the computer by (Mac: Settings > General > About > Name), not a network address. */
export function machineName(override?: string): string {
  const name = override?.trim()
    || (process.platform === "darwin" ? sh("/usr/sbin/scutil", ["--get", "ComputerName"]).trim() : "")
    || (process.platform === "win32" ? (process.env.COMPUTERNAME ?? "").trim() : "")
    || hostname();
  return name.slice(0, 80);
}

/** Reads the end of a file (the logs can be large). */
function readEnd(file: string | undefined, bytes = 8192): string {
  if (!file) return "";
  try {
    const size = statSync(file).size;
    const fd = openSync(file, "r");
    try {
      const buf = Buffer.alloc(Math.min(bytes, size));
      readSync(fd, buf, 0, buf.length, size - buf.length);
      return buf.toString("utf8");
    } finally { closeSync(fd); }
  } catch { return ""; }
}

const sizeOf = (file: string) => { try { return statSync(file).size; } catch { return 0; } };

/** Calls a Supabase RPC with the public key; the function itself checks the team key. */
export async function rpc(remote: Remote, fn: string, args: Record<string, unknown>, fetchFn: typeof fetch = fetch): Promise<any> {
  const r = await fetchFn(`${remote.url.replace(/\/+$/, "")}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: remote.key, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await r.text();
  if (!r.ok) {
    let msg = text.slice(0, 200);
    try { msg = JSON.parse(text).message ?? msg; } catch { /* not JSON */ }
    throw new Error(`${fn}: HTTP ${r.status} ${msg}`);
  }
  return text ? JSON.parse(text) : null;
}

/** Supabase address and public key, from the team app (cached so a restart without internet still runs the daily batch). */
export async function fetchRemote(team: Team, fetchFn: typeof fetch = fetch, cacheFile?: string): Promise<Remote | null> {
  try {
    const r = await fetchFn(`${team.url}/api/bot/config`, { headers: { Authorization: `Bearer ${team.key}` }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json() as { supabaseUrl?: string; supabaseKey?: string };
    const remote = d.supabaseUrl && d.supabaseKey ? { url: d.supabaseUrl, key: d.supabaseKey } : null;
    if (remote && cacheFile) writeFileSync(cacheFile, JSON.stringify(remote));
    return remote;
  } catch (e) {
    if (cacheFile && existsSync(cacheFile)) return JSON.parse(readFileSync(cacheFile, "utf8")) as Remote;
    throw e;
  }
}

function log(msg: string) {
  mkdirSync(join(ROOT, "logs"), { recursive: true });
  const line = `${new Date().toISOString()} ${msg}\n`;
  appendFileSync(join(ROOT, "logs", "agent.log"), line);
  process.stdout.write(line);
}

/** One agent per install: a second copy (a double login, a manual start) exits quietly. */
function takeLock(file: string): boolean {
  if (existsSync(file)) {
    const pid = Number(readFileSync(file, "utf8"));
    try { if (pid && pid !== process.pid) { process.kill(pid, 0); return false; } } catch { /* stale */ }
  }
  writeFileSync(file, String(process.pid));
  return true;
}

/** Runs one batch (src/cli.ts) as a child process, output appended to logs/<date>.log. Resolves with its result. */
function runBatch(): { done: Promise<{ ok: boolean; detail: string }>; stop: () => void; logFile: string } {
  const date = localDate();
  const logFile = join(ROOT, "logs", `${date}.log`);
  appendFileSync(logFile, `\n=== ${new Date().toISOString()} run started by the agent ===\n`);
  const fd = openSync(logFile, "a");
  const cmd = process.env.ZT_AGENT_CMD;   // tests swap the batch for a quick command
  const child = cmd
    ? spawn(cmd, { cwd: ROOT, shell: true, stdio: ["ignore", fd, fd], windowsHide: true })
    : spawn(process.execPath, ["--experimental-strip-types", "--no-warnings", join("src", "cli.ts")], { cwd: ROOT, stdio: ["ignore", fd, fd], windowsHide: true });
  const done = new Promise<{ ok: boolean; detail: string }>((res) => {
    const finish = (code: number | null, err?: Error) => {
      try { closeSync(fd); } catch { /* already closed */ }
      const tail = (() => { try { return readFileSync(logFile, "utf8").trim().split("\n").slice(-1)[0] ?? ""; } catch { return ""; } })();
      res({ ok: code === 0, detail: err ? err.message : code === 0 ? `Done: files in out/${date}/` : `Stopped (exit ${code}): ${tail}`.slice(0, 300) });
    };
    child.on("error", (e) => finish(1, e));
    child.on("exit", (code) => finish(code));
  });
  // Ask nicely first (the batch closes its browser), then force it if it doesn't exit.
  const stop = () => {
    child.kill();
    setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL"); }, 15_000).unref();
  };
  return { done, stop, logFile };
}

export async function main(args = process.argv.slice(2)) {
  const once = args.includes("--once");
  mkdirSync(join(ROOT, "data"), { recursive: true });
  const lock = join(ROOT, "data", "agent.lock");
  const stateFile = join(ROOT, "data", "agent-state.json");
  if (!takeLock(lock)) { console.log("The lead bot agent is already running."); return; }
  const releaseLock = () => { try { if (readFileSync(lock, "utf8") === String(process.pid)) rmSync(lock); } catch { /* gone */ } };
  process.on("exit", releaseLock);

  const readState = (): AgentState => { try { return JSON.parse(readFileSync(stateFile, "utf8")); } catch { return {}; } };
  const saveState = (s: AgentState) => writeFileSync(stateFile, JSON.stringify(s));

  const env = () => ({ ...loadEnv(join(ROOT, ".env")), ...process.env });
  const intervalMs = Math.max(5, Number(env().ZT_AGENT_INTERVAL ?? 60)) * 1000;
  const machine = machineName(env().ZT_MACHINE_NAME);
  const mid = machineId(join(ROOT, "data"));
  log(`agent ${VERSION} started on ${machine} (pid ${process.pid})`);

  let remote: Remote | null = null;
  let current: { request?: string; startedAt: string; stop: () => void; logFile: string; watch: { size: number; quiet: number }; stalled?: string } | null = null;
  // The newest batch log, for the page's "last log lines" (also while idle).
  let lastLog: string | undefined = (() => {
    try {
      const f = readdirSync(join(ROOT, "logs")).filter((n) => /^\d{4}-\d{2}-\d{2}\.log$/.test(n)).sort().pop();
      return f ? join(ROOT, "logs", f) : undefined;
    } catch { return undefined; }
  })();
  const stallMin = Math.max(1, Number(env().ZT_STALL_MIN ?? 30) || 30);
  const stallTicks = Math.max(1, Math.ceil((stallMin * 60_000) / intervalMs));
  let lastTickAt = Date.now();
  let stopping = false;
  const stopAll = () => { stopping = true; current?.stop(); setTimeout(() => process.exit(0), 2000).unref(); };
  process.on("SIGTERM", stopAll);
  process.on("SIGINT", stopAll);

  const start = (request?: string) => {
    const s = readState();
    saveState({ ...s, lastRunDate: localDate(), activeRequest: request });
    log(request ? `Run now (request ${request}): starting a batch` : "daily run: starting a batch");
    const b = runBatch();
    lastLog = b.logFile;
    current = { request, startedAt: new Date().toISOString(), stop: b.stop, logFile: b.logFile, watch: { size: sizeOf(b.logFile), quiet: 0 } };
    return b.done.then(async (r) => {
      if (current?.stalled) r = { ok: false, detail: current.stalled };
      log(`batch finished: ${r.detail}`);
      current = null;
      saveState({ ...readState(), activeRequest: undefined });
      if (request && remote) {
        const team = teamFromEnv(env());
        await rpc(remote, "zt_run_finished", { p_key: team!.key, p_run_id: request, p_ok: r.ok, p_detail: r.detail }).catch((e) => log(`could not report the result: ${e.message}`));
      }
    });
  };

  // A request this agent was running when the computer shut down is reported as interrupted, so the page doesn't wait on it.
  let interrupted = readState().activeRequest;

  let running: Promise<void> | null = null;
  const tick = async () => {
    let team: Team | null;
    const e = env();
    try { team = teamFromEnv(e); } catch (err) { log(`settings: ${(err as Error).message}`); team = null; }
    // Ticks after a long gap (the computer slept) don't count toward the stall limit: the batch was paused too.
    const awake = Date.now() - lastTickAt < intervalMs * 3;
    lastTickAt = Date.now();
    if (current && !current.stalled && stallTick(current.watch, sizeOf(current.logFile), awake, stallTicks)) {
      const last = logTail(readEnd(current.logFile), 1);
      current.stalled = `Stopped: no progress for ${stallMin} min. Last log line: ${last}`.slice(0, 300);
      log(`batch stuck for ${stallMin} min: stopping it`);
      appendFileSync(current.logFile, `\n=== ${new Date().toISOString()} stopped by the agent: no progress for ${stallMin} min ===\n`);
      current.stop();
    }
    await checkIn(team, e);
    // After the check-in, so a reinstalled computer first gets its last run date back. Runs without the team app too.
    if (!current && dailyDue(readState(), new Date(), e.ZT_RUN_AT)) running = start();
  };

  const checkIn = async (team: Team | null, e: Record<string, string | undefined>) => {
    if (!team || !(e.ZT_SDR_NAME ?? "").trim()) return;
    try {
      remote ??= await fetchRemote(team, fetch, join(ROOT, "data", "agent-config.json"));
      if (!remote) return;
      if (interrupted) {
        await rpc(remote, "zt_run_finished", { p_key: team.key, p_run_id: interrupted, p_ok: false, p_detail: "Interrupted: the computer was turned off or restarted during the run." });
        saveState({ ...readState(), activeRequest: undefined });
        interrupted = undefined;
      }
      const end = readEnd(current?.logFile ?? lastLog);
      const prog = current ? parseProgress(end) : null;
      const label = current ? (current.request ? "Run now" : "Daily run") : "";
      const res = await rpc(remote, "zt_agent_poll", {
        p_key: team.key, p_sdr: team.sdr, p_machine: machine, p_machine_id: mid, p_last_run_date: readState().lastRunDate ?? null,
        p_os: process.platform, p_version: VERSION,
        p_state: current ? "running" : "idle", p_run_id: current?.request ?? null,
        p_detail: current ? (prog ? `${label} · ${prog.step}` : `${label} · starting`) : nextRunText(readState(), e.ZT_RUN_AT),
        p_started_at: current?.startedAt ?? null,
        p_progress: current ? (prog?.pct ?? 0) : null,
        p_log_tail: logTail(end) || null,
      });
      // After a reinstall the local state is gone: take the last run date back from this computer's record,
      // so the daily run doesn't run twice in one day.
      if (typeof res?.last_run_date === "string" && res.last_run_date > (readState().lastRunDate ?? "")) {
        saveState({ ...readState(), lastRunDate: res.last_run_date });
      }
      if (res?.run && !current) running = start(String(res.run));
    } catch (err) {
      log(`team check-in failed: ${(err as Error).message}`);
    }
  };

  await tick();
  if (once) { await running; await tick(); return; }
  while (!stopping) {
    await new Promise((r) => setTimeout(r, intervalMs));
    await tick();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { log(`agent stopped: ${e?.stack ?? e}`); process.exit(1); });
}
