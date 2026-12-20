import Link from "next/link";
import { headers } from "next/headers";
import { listRuns, listChecks, blobConfigured, setupCode, publicOrigin, installerReady, type RunRecord, type CheckRecord, type Row } from "@/lib/leadbot";
import { Card, PageHeader, btnPrimary, btnGhost } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Lead Bot · ZenTrades SDR Command Center" };

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const tierColor: Record<string, string> = { A: "bg-emerald-100 text-emerald-800", B: "bg-amber-100 text-amber-800", C: "bg-slate-100 text-slate-700" };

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

export default async function LeadBot({ searchParams }: { searchParams: Promise<{ sdr?: string }> }) {
  const { sdr } = await searchParams;
  const ready = blobConfigured();
  const code = setupCode(publicOrigin(await headers()));
  const hasInstaller = { windows: installerReady("windows"), mac: installerReady("mac") };
  const dl = (os: "windows" | "mac") => `/lead-bot/download?os=${os}${hasInstaller[os] ? "&kind=installer" : ""}`;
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
      <PageHeader
        title="Lead Bot"
        subtitle="Each SDR runs the bot on their own computer. Every run shows up here for them and the team."
        action={
          <div className="flex gap-2">
            <a href={dl("windows")} className={btnPrimary}>{hasInstaller.windows ? "Install on Windows" : "Download for Windows"}</a>
            <a href={dl("mac")} className={btnGhost}>{hasInstaller.mac ? "Install on Mac" : "Download for Mac"}</a>
          </div>
        }
      />

      {!ready && (
        <Card className="mb-5"><p className="p-4 text-sm text-muted">
          Storage isn&apos;t connected yet. In Vercel → Project → Storage, create a <b>Blob</b> store and connect it to this
          project, add <code>TEAM_UPLOAD_KEY</code> under Environment Variables, then redeploy. Downloads work already; runs appear once storage is on.
        </p></Card>
      )}

      <Card className="mb-5">
        <div className="grid gap-4 p-4 text-sm md:grid-cols-2">
          <div>
            <h2 className="mb-2 font-semibold text-navy">Set up a computer (once, about 5 minutes)</h2>
            <ol className="list-decimal space-y-1 pl-5 text-muted">
              <li>Download the installer for Windows or Mac (buttons above) and open it.
                {" "}<span className="text-xs">Not signed yet: on Windows choose <i>More info → Run anyway</i>; on Mac, right-click the file → <i>Open</i>.</span></li>
              <li>Enter your name, your HubSpot token (read-only) and the team setup code on the right.</li>
              <li>{hasInstaller.mac ? "On Mac, open “ZenTrades Lead Bot” from Applications to enter them." : "Pick the time it should run every day."}</li>
              <li>Run <i>Check HubSpot dedupe</i> once. After that the bot runs daily and its leads show up here.</li>
            </ol>
            <p className="mt-2 text-xs text-muted">
              Prefer doing it by hand? <a className="underline" href="/lead-bot/download?os=windows">Windows zip</a> · <a className="underline" href="/lead-bot/download?os=mac">Mac zip</a> (see START-HERE.txt inside).
            </p>
          </div>
          <div>
            <h2 className="mb-2 font-semibold text-navy">Team setup code</h2>
            {code ? (
              <>
                <code className="block select-all break-all rounded-md border border-line bg-canvas p-2 font-mono text-xs">{code}</code>
                <p className="mt-1 text-xs text-muted">Click it to select, then copy. It links the bot to this page and the team dedupe: share it only inside the team.</p>
              </>
            ) : (
              <p className="text-muted">Add <code>TEAM_UPLOAD_KEY</code> in Vercel → Settings → Environment Variables and redeploy to get the code.</p>
            )}
          </div>
        </div>
      </Card>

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

        <Card title="Recent runs" className="xl:col-span-2">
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
                  <td className="px-4 py-2 text-right"><Link className="text-steel hover:underline" href={`/lead-bot/runs/${r.id}`}>Open</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <Card title={`${sdr ? `${sdr}'s` : "Team"} leads, last 7 days (${teamLeads.length})`} className="mt-5">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-canvas text-left text-xs uppercase text-muted">
              <tr>{["Date", "SDR", "Company", "Industry", "Location", "Tier", "Reviews 60d", "Software", "Phone"].map((h) => <th key={h} className="whitespace-nowrap px-4 py-2">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {teamLeads.length === 0 && <tr><td colSpan={9} className="px-4 py-6 text-center text-muted">Nothing yet.</td></tr>}
              {teamLeads.map((l, i) => (
                <tr key={`${l._run}-${i}`}>
                  <td className="whitespace-nowrap px-4 py-2">{l._date}</td>
                  <td className="whitespace-nowrap px-4 py-2">{l._sdr}</td>
                  <td className="px-4 py-2"><Link className="font-medium text-steel hover:underline" href={`/lead-bot/runs/${l._run}`}>{l["Company name"]}</Link><div className="text-xs text-muted">{l["Company Domain Name"]}</div></td>
                  <td className="px-4 py-2">{l["Industry they are from?"]}</td>
                  <td className="whitespace-nowrap px-4 py-2">{l["City"]}, {l["State/Region"]}</td>
                  <td className="px-4 py-2"><span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${tierColor[l["Lead Tier"]] ?? ""}`}>{l["Lead Tier"]} {l["Lead Score"]}</span></td>
                  <td className="px-4 py-2">{l["Recent Reviews (60d)"]}</td>
                  <td className="px-4 py-2">{l["Using competitor's product"] || <span className="text-muted">{l["Software Verify"]}</span>}</td>
                  <td className="whitespace-nowrap px-4 py-2">{l["Phone Number"]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
