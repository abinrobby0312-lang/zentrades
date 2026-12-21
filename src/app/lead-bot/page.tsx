import Link from "next/link";
import { headers } from "next/headers";
import { listRuns, listChecks, blobConfigured, setupCode, publicOrigin, botStatus, type RunRecord, type CheckRecord, type Row, type BotStatus, type Agent } from "@/lib/leadbot";
import { Card, PageHeader, btnPrimary, btnGhost } from "@/components/ui";
import { exportQueryString, signExport, type ExportQuery } from "@/lib/export";
import { CopyButton } from "./copy-button";
import { RunExport } from "./run-export";
import { runNow } from "./actions";
import { AutoRefresh } from "./auto-refresh";
import { RunButton } from "./run-button";
import { Dropdown, Collapsible } from "./menu";
import { SetupTabs } from "./setup-tabs";
import { LeadsTable } from "./leads-table";

export const dynamic = "force-dynamic";
export const metadata = { title: "Lead Bot · ZenTrades Lead Bot" };

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

function Kpi({ label, value, note }: { label: string; value: React.ReactNode; note?: string }) {
  return (
    <div className="rounded-lg border border-line bg-white p-4">
      <div className="text-xs uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-navy">{value}</div>
      {note && <div className="text-xs text-muted">{note}</div>}
    </div>
  );
}

function CheckBadge({ c }: { c?: CheckRecord }) {
  if (!c) return <span className="text-xs text-muted">not run</span>;
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${c.ok ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"}`}
      title={`${c.caught} of ${c.total} caught · ${c.at.slice(0, 10)}`}>
      {c.ok ? "Pass" : "Missed some"} · {c.at.slice(5, 10)}
    </span>
  );
}

function ago(iso: string | null, now: number): string {
  if (!iso) return "";
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}

const requestText: Record<string, string> = { pending: "Waiting for the computer", running: "Running", done: "Finished", failed: "Failed", expired: "Expired (computer was off)", cancelled: "Cancelled" };

/** Running badge, progress bar and current step. Agents before 1.2.0 send no progress: badge only. */
function RunProgress({ agent, now }: { agent: Agent; now: number }) {
  const [label, ...step] = (agent.detail ?? "Running").split(" · ");
  const pct = typeof agent.progress === "number" ? Math.max(0, Math.min(100, agent.progress)) : null;
  return (
    <div className="min-w-48">
      <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Running · {label} · since {ago(agent.started_at, now)}</span>
      {pct !== null && (
        <div className="mt-1.5 flex items-center gap-2">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-amber-500 transition-all" style={{ width: `${Math.max(2, pct)}%` }} />
          </div>
          <span className="text-xs font-medium tabular-nums text-slate-700">{pct}%</span>
        </div>
      )}
      {step.length > 0 && <div className="mt-1 text-xs text-muted">{step.join(" · ")}</div>}
      {pct === null && <div className="mt-1 text-xs text-muted">Progress shows after updating the bot (run the install command again).</div>}
    </div>
  );
}

function Computers({ status, error }: { status: BotStatus | null; error: string | null }) {
  if (error) return <p className="p-4 text-sm text-rose-700">Couldn&apos;t reach the run queue: {error}</p>;
  if (!status) return <p className="p-4 text-sm text-muted">The run queue isn&apos;t set up yet (add <code>SUPABASE_URL</code> and <code>SUPABASE_PUBLISHABLE_KEY</code> in Vercel and redeploy).</p>;
  const now = Date.parse(status.now);
  const sdrs = [...new Set(status.agents.map((a) => a.sdr))].sort();
  if (sdrs.length === 0) return <p className="p-4 text-sm text-muted">No computers yet. Run the install command above on each SDR&apos;s computer; it shows up here within a minute.</p>;
  return (
    <table className="w-full text-sm">
      <thead className="bg-canvas text-left text-xs uppercase text-muted">
        <tr><th className="px-4 py-2">SDR</th><th className="px-4 py-2">Computer</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Last Run now</th><th className="px-4 py-2" /></tr>
      </thead>
      <tbody className="divide-y divide-line">
        {sdrs.map((sdr) => {
          const machines = status.agents.filter((a) => a.sdr === sdr);
          const online = machines.filter((a) => now - Date.parse(a.last_seen) < 3 * 60_000);
          const busy = online.find((a) => a.state === "running");
          const req = status.requests.find((r) => r.sdr === sdr);
          const open = req && (req.status === "pending" || req.status === "running");
          return (
            <tr key={sdr} className="align-top">
              <td className="px-4 py-2 font-medium">{sdr}</td>
              <td className="px-4 py-2">
                {machines.map((a) => <div key={a.machine}>{a.machine} <span className="text-xs text-muted">{a.os === "darwin" ? "Mac" : a.os === "win32" ? "Windows" : a.os} · v{a.version}</span></div>)}
              </td>
              <td className="px-4 py-2">
                {busy ? <RunProgress agent={busy} now={now} />
                  : online.length ? <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">Online</span>
                  : <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">Offline · seen {ago(machines.map((a) => a.last_seen).sort().at(-1) ?? null, now)}</span>}
                {!busy && online[0]?.detail && <div className="mt-1 text-xs text-muted">{online[0].detail}</div>}
                {(() => {
                  const tail = (busy ?? online[0] ?? machines.slice().sort((a, b) => b.last_seen.localeCompare(a.last_seen))[0])?.log_tail;
                  return tail ? (
                    <details className="mt-1 text-xs">
                      <summary className="cursor-pointer text-muted">Last log lines</summary>
                      <pre className="mt-1 max-h-48 max-w-md overflow-auto whitespace-pre-wrap rounded border border-line bg-canvas p-2 font-mono text-[11px]">{tail}</pre>
                    </details>
                  ) : null;
                })()}
              </td>
              <td className="px-4 py-2 text-xs">
                {req ? <><div className={req.status === "failed" ? "text-rose-700" : req.status === "done" ? "text-emerald-700" : ""}>{requestText[req.status] ?? req.status} · {ago(req.finished_at ?? req.picked_up_at ?? req.requested_at, now)}</div>
                  {req.detail && <div className="text-muted">{req.detail}</div>}</> : <span className="text-muted">never</span>}
              </td>
              <td className="px-4 py-2 text-right">
                {open ? <span className="text-xs text-muted">{req!.status === "pending" ? "Queued" : "Running"}</span> : (
                  <form action={runNow}>
                    <input type="hidden" name="sdr" value={sdr} />
                    <RunButton label={online.length ? "Run now" : "Run when online"} className={btnPrimary} />
                  </form>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Export menu: CSV downloads, and live Google Sheets links (=IMPORTDATA with a signed URL). */
function ExportMenu({ origin, sdr }: { origin: string; sdr?: string }) {
  const dl = (q: ExportQuery) => `/lead-bot/export?${exportQueryString(q)}`;
  const sheet = (q: ExportQuery) => {
    const sig = signExport(q);
    return sig ? `=IMPORTDATA("${origin}/api/bot/export?${exportQueryString(q)}&sig=${sig}")` : null;
  };
  const who = sdr ? `${sdr}'s` : "Team";
  const link = "text-steel hover:underline";
  return (
    <Dropdown label="Download all" icon="download" buttonClass={`${btnGhost} py-1 text-xs`} panelClass="w-[26rem]">
      <div className="p-2 text-xs">
        <div className="mb-1 font-semibold text-navy">Download CSV ({who.toLowerCase() === "team" ? "whole team" : sdr})</div>
        <p className="mb-2 text-muted">Opens in Excel, or in Google Sheets with File → Import.</p>
        <table className="mb-3 w-full">
          <tbody>
            {[7, 30, 90].map((days) => (
              <tr key={days}>
                <td className="py-0.5 pr-2 text-muted">Last {days} days</td>
                <td className="py-0.5 pr-2"><a className={link} href={dl({ type: "leads", days, sdr })} download>Leads</a></td>
                <td className="py-0.5"><a className={link} href={dl({ type: "contacts", days, sdr })} download>Decision-makers</a></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mb-1 font-semibold text-navy">Link to Google Sheets (stays up to date)</div>
        <ol className="mb-2 list-decimal pl-4 text-muted">
          <li>Open a <a className={link} href="https://sheets.new" target="_blank" rel="noreferrer">new Google Sheet</a>.</li>
          <li>Copy a formula below, click cell A1 and paste. Sheets refreshes it about every hour.</li>
        </ol>
        {(["leads", "contacts"] as const).map((type) => {
          const f = sheet({ type, days: 30, sdr });
          return f ? (
            <div key={type} className="mb-2">
              <div className="mb-0.5 flex items-center justify-between"><span>{who} {type}, last 30 days</span><CopyButton text={f} label="Copy formula" className={link} /></div>
              <code className="block truncate rounded border border-line bg-canvas p-1 font-mono text-[10px]" title={f}>{f}</code>
            </div>
          ) : null;
        })}
        <p className="text-muted">Anyone with a formula&apos;s link can read that list: share the sheet only inside the team.</p>
      </div>
    </Dropdown>
  );
}

export default async function LeadBot({ searchParams }: { searchParams: Promise<{ sdr?: string }> }) {
  const { sdr } = await searchParams;
  const ready = blobConfigured();
  const origin = publicOrigin(await headers());
  const code = setupCode(origin);
  let status: BotStatus | null = null, statusError: string | null = null;
  try { status = await botStatus(); } catch (e) { statusError = (e as Error).message; }
  const [runs, checks] = ready ? await Promise.all([listRuns(daysAgo(30)), listChecks()]) : [[] as RunRecord[], [] as CheckRecord[]];
  const today = daysAgo(0), weekStart = daysAgo(6);
  const sdrs = [...new Set(runs.map((r) => r.sdr))].sort();
  const lastCheck = (name: string) => checks.find((c) => c.sdr === name);
  const shown = runs.filter((r) => !sdr || r.sdr === sdr);
  const leadsOf = (rs: RunRecord[]) => rs.reduce((n, r) => n + r.leads.length, 0);
  const week = shown.filter((r) => r.date >= weekStart);
  const teamLeads: Row[] = week.flatMap((r) => r.leads.map((l) => ({ ...l, _sdr: r.sdr, _date: r.date, _run: r.id })));

  return (
    <div>
      <AutoRefresh />
      <PageHeader
        title="Lead Bot"
        subtitle="The bot runs on each SDR's own computer when you press Run now. Every run shows up here, ready to download."
      />

      {!ready && (
        <Card className="mb-5"><p className="p-4 text-sm text-muted">
          Storage isn&apos;t connected yet. In Vercel → Project → Storage, create a <b>Blob</b> store and connect it to this
          project, add <code>TEAM_UPLOAD_KEY</code> under Environment Variables, then redeploy. Runs appear once storage is on.
        </p></Card>
      )}

      <Card title="Computers" className="mb-5">
        <Computers status={status} error={statusError} />
        <p className="border-t border-line px-4 py-2 text-xs text-muted">
          Run now starts a batch on that SDR&apos;s computer within about a minute (it searches from their own internet connection). A batch takes 20–40 minutes and shows a progress bar here; its leads appear below when it finishes. A batch that makes no progress for 30 minutes stops by itself.
          If the computer is off, the run starts when it&apos;s next on (within 12 hours).
        </p>
      </Card>

      <Collapsible id="setup" title="Set up a computer" defaultOpen={!status?.agents.length}
        summary={status?.agents.length ? "Add another SDR's computer, or update the bot (about 5 minutes)" : "Do this once on each SDR's computer (about 5 minutes)"}>
        {code ? (
          <SetupTabs mac={`curl -fsSL ${origin}/api/bot/install.sh | bash -s -- ${code}`} windows={`$env:ZT_SETUP_CODE='${code}'; irm ${origin}/api/bot/install.ps1 | iex`} />
        ) : (
          <p className="p-4 text-sm text-muted">Add <code>TEAM_UPLOAD_KEY</code> in Vercel → Settings → Environment Variables and redeploy to get the install command.</p>
        )}
      </Collapsible>

      <div className="mb-5 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">Show:</span>
        <Link href="/lead-bot" className={`rounded-full px-3 py-1 ${!sdr ? "bg-navy text-white" : "border border-line bg-white"}`}>Whole team</Link>
        {sdrs.map((s) => (
          <Link key={s} href={`/lead-bot?sdr=${encodeURIComponent(s)}`} className={`rounded-full px-3 py-1 ${sdr === s ? "bg-navy text-white" : "border border-line bg-white"}`}>{s}</Link>
        ))}
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Leads today" value={leadsOf(shown.filter((r) => r.date === today))} />
        <Kpi label="Leads, last 7 days" value={leadsOf(week)} />
        <Kpi label={sdr ? "Runs, last 7 days" : "SDRs running"} value={sdr ? week.length : new Set(week.map((r) => r.sdr)).size} note={sdr ? undefined : "last 7 days"} />
        <Kpi label="Tier A, last 7 days" value={teamLeads.filter((l) => l["Lead Tier"] === "A").length} />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="By SDR" className="xl:col-span-1">
          <table className="w-full text-sm">
            <thead className="bg-canvas text-left text-xs uppercase text-muted"><tr><th className="px-4 py-2">SDR</th><th className="px-4 py-2">Today</th><th className="px-4 py-2">7 days</th><th className="px-4 py-2">HubSpot check</th></tr></thead>
            <tbody className="divide-y divide-line">
              {sdrs.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-muted">No runs yet.</td></tr>}
              {sdrs.map((s) => {
                const mine = runs.filter((r) => r.sdr === s);
                return (
                  <tr key={s}>
                    <td className="px-4 py-2"><Link className="text-steel hover:underline" href={`/lead-bot?sdr=${encodeURIComponent(s)}`}>{s}</Link></td>
                    <td className="px-4 py-2">{leadsOf(mine.filter((r) => r.date === today))}</td>
                    <td className="px-4 py-2">{leadsOf(mine.filter((r) => r.date >= weekStart))}</td>
                    <td className="px-4 py-2"><CheckBadge c={lastCheck(s)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>

        <Card title="Recent runs" className="xl:col-span-2" action={<ExportMenu origin={origin} sdr={sdr} />}>
          <table className="w-full text-sm">
            <thead className="bg-canvas text-left text-xs uppercase text-muted"><tr><th className="px-4 py-2">Date</th><th className="px-4 py-2">SDR</th><th className="px-4 py-2">Leads</th><th className="px-4 py-2">Checks</th><th className="px-4 py-2" /></tr></thead>
            <tbody className="divide-y divide-line">
              {shown.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-muted">No runs in the last 30 days.</td></tr>}
              {shown.slice(0, 15).map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2">{r.date}</td>
                  <td className="px-4 py-2">{r.sdr}</td>
                  <td className="px-4 py-2">{r.leads.length}</td>
                  <td className="px-4 py-2">{r.ok ? <span className="text-emerald-700">passed</span> : <span className="text-rose-700">short / failed</span>}</td>
                  <td className="whitespace-nowrap px-4 py-2 text-right">
                    <div className="inline-flex items-center gap-2">
                      <RunExport origin={origin} run={r.id} files={r.files} />
                      <Link className={`${btnGhost} py-1 text-xs`} href={`/lead-bot/runs/${r.id}`}>Open</Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <Card title={`${sdr ? `${sdr}'s` : "Team"} leads, last 7 days (${teamLeads.length})`} className="mt-5">
        <LeadsTable rows={teamLeads as Record<string, string>[]} />
      </Card>
    </div>
  );
}
