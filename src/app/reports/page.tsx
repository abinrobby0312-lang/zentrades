/** Reports built from the lead bot's runs (Blob): volume, quality and coverage, per SDR and for the team. */
import Link from "next/link";
import { listRuns, blobConfigured, type RunRecord, type Row } from "@/lib/leadbot";
import { Card, PageHeader, btnGhost, btnPrimary } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports · ZenTrades Lead Bot" };

const RANGES = [7, 30, 90] as const;
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : "–");

/** Companies in a run that have at least one named contact (a decision-maker, not just the company line). */
function namedCompanies(r: RunRecord): Set<string> {
  return new Set(r.contacts.filter((c) => (c["First Name"] ?? "").trim()).map((c) => (c["Company Name"] ?? "").trim().toLowerCase()));
}

function countBy(rows: Row[], key: (r: Row) => string): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) { const k = key(r).trim() || "Unknown"; m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function Kpi({ label, value, note }: { label: string; value: React.ReactNode; note?: string }) {
  return (
    <div className="rounded-lg border border-line bg-white p-4">
      <div className="text-xs uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-navy">{value}</div>
      {note && <div className="text-xs text-muted">{note}</div>}
    </div>
  );
}

/** Horizontal bars, one series: each row is labelled, so the bars need no legend. */
function Bars({ rows, total, limit = 10, order }: { rows: [string, number][]; total: number; limit?: number; order?: string[] }) {
  if (!rows.length) return <p className="p-4 text-sm text-muted">Nothing yet.</p>;
  const shown = rows.slice(0, limit), rest = rows.slice(limit).reduce((n, [, v]) => n + v, 0);
  const list = [...shown, ...(rest ? [["Other", rest] as [string, number]] : [])];
  // Ordinal categories (tiers, sizes) keep their natural order; the rest stay largest first.
  if (order) list.sort((a, b) => (order.indexOf(a[0]) + 1 || 99) - (order.indexOf(b[0]) + 1 || 99));
  const max = Math.max(...list.map(([, n]) => n));
  return (
    <ul className="space-y-2.5 p-4">
      {list.map(([k, n]) => (
        <li key={k} className="text-sm" title={`${k}: ${n} (${pct(n, total)})`}>
          <div className="flex justify-between gap-3"><span className="truncate">{k}</span><span className="tabular-nums text-ink">{n} <span className="text-muted">· {pct(n, total)}</span></span></div>
          <div className="mt-1 h-2 rounded bg-canvas"><div className="h-2 rounded bg-steel" style={{ width: `${Math.max(2, (n / max) * 100)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

/** Leads per day: vertical bars on a zero baseline, a native tooltip per bar, and the numbers in the table below. */
function PerDay({ days, byDay }: { days: string[]; byDay: Map<string, number> }) {
  const max = Math.max(1, ...days.map((d) => byDay.get(d) ?? 0));
  return (
    <div className="p-4">
      <div className="flex h-44 items-end gap-[2px]" role="img" aria-label="Leads per day">
        {days.map((d) => {
          const n = byDay.get(d) ?? 0;
          return (
            <div key={d} className="group relative flex h-full flex-1 items-end" title={`${d}: ${n} leads`}>
              <div className={`w-full rounded-t ${n ? "bg-brand" : "bg-line"}`} style={{ height: n ? `${Math.max(3, (n / max) * 100)}%` : "2px" }} />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted"><span>{days[0]}</span><span>max {max} / day</span><span>{days.at(-1)}</span></div>
    </div>
  );
}

export default async function Reports({ searchParams }: { searchParams: Promise<{ days?: string; sdr?: string }> }) {
  const sp = await searchParams;
  const days = (RANGES as readonly number[]).includes(Number(sp.days)) ? Number(sp.days) : 30;
  const sdr = sp.sdr?.trim() || undefined;
  if (!blobConfigured()) {
    return (<div><PageHeader title="Reports" /><Card><p className="p-4 text-sm text-muted">Run storage isn&apos;t connected yet, so there&apos;s nothing to report.</p></Card></div>);
  }
  const all = await listRuns(daysAgo(days - 1));
  const sdrs = [...new Set(all.map((r) => r.sdr))].sort();
  const runs = all.filter((r) => !sdr || r.sdr === sdr);
  const leads = runs.flatMap((r) => r.leads);
  const named = runs.reduce((n, r) => n + namedCompanies(r).size, 0);
  const contacts = runs.reduce((n, r) => n + r.contacts.filter((c) => (c["First Name"] ?? "").trim()).length, 0);
  const tierA = leads.filter((l) => l["Lead Tier"] === "A").length;
  const dayList = Array.from({ length: days }, (_, i) => daysAgo(days - 1 - i));
  const byDay = new Map<string, number>();
  for (const r of runs) byDay.set(r.date, (byDay.get(r.date) ?? 0) + r.leads.length);
  const q = (o: { days?: number; sdr?: string | null }) => {
    const p = new URLSearchParams();
    p.set("days", String(o.days ?? days));
    const s = o.sdr === undefined ? sdr : o.sdr;
    if (s) p.set("sdr", s);
    return `/reports?${p}`;
  };
  const exportHref = (type: string) => `/lead-bot/export?${new URLSearchParams({ type, days: String(days), ...(sdr ? { sdr } : {}) })}`;
  const pill = (on: boolean) => `rounded-full px-3 py-1 text-xs font-medium ${on ? "bg-navy text-white" : "border border-line bg-white text-ink hover:bg-canvas"}`;

  return (
    <div>
      <PageHeader title="Reports" subtitle={`${sdr ?? "Whole team"} · last ${days} days · from the lead bot's runs`}
        action={<div className="flex gap-2"><a className={btnPrimary} href={exportHref("sheet")} download>Download lead sheet</a><a className={btnGhost} href={exportHref("leads")} download>Companies CSV</a><a className={btnGhost} href={exportHref("contacts")} download>Decision-makers CSV</a></div>} />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        {RANGES.map((d) => <Link key={d} className={pill(d === days)} href={q({ days: d })}>Last {d} days</Link>)}
        <span className="mx-1 h-5 w-px bg-line" />
        <Link className={pill(!sdr)} href={q({ sdr: null })}>Whole team</Link>
        {sdrs.map((s) => <Link key={s} className={pill(s === sdr)} href={q({ sdr: s })}>{s}</Link>)}
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Runs" value={runs.length} note={`${runs.filter((r) => r.ok).length} passed all checks`} />
        <Kpi label="Leads" value={leads.length} note={runs.length ? `${Math.round(leads.length / runs.length)} per run` : undefined} />
        <Kpi label="Tier A" value={pct(tierA, leads.length)} note={`${tierA} leads`} />
        <Kpi label="With a named decision-maker" value={pct(named, leads.length)} note={`${named} of ${leads.length} companies`} />
        <Kpi label="Named contacts" value={contacts} />
      </div>

      <Card title="Leads per day" className="mb-5"><PerDay days={dayList} byDay={byDay} /></Card>

      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        <Card title="By trade"><Bars rows={countBy(leads, (l) => l["Industry they are from?"] ?? "")} total={leads.length} /></Card>
        <Card title="By state / province"><Bars rows={countBy(leads, (l) => l["State/Region"] ?? "")} total={leads.length} /></Card>
        <Card title="Lead tier"><Bars rows={countBy(leads, (l) => (l["Lead Tier"] ? `Tier ${l["Lead Tier"]}` : ""))} total={leads.length} order={["Tier A", "Tier B", "Tier C"]} /></Card>
        <Card title="Software they use"><Bars rows={countBy(leads, (l) => l["Using competitor's product"] || "Not found")} total={leads.length} /></Card>
        <Card title="Employee size"><Bars rows={countBy(leads, (l) => l["Employee Size"] ?? "")} total={leads.length} order={["Single Owner", "2 to 5", "5 to 10", "10 to 20", "20 to 30", "30 to 50", "Have to Update"]} /></Card>
        <Card title="Intent level"><Bars rows={countBy(leads, (l) => l["Intent Level"] ?? "")} total={leads.length} order={["High", "Medium", "Low", "None"]} /></Card>
      </div>

      <Card title="By SDR">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-canvas text-left text-xs uppercase text-muted">
              <tr>{["SDR", "Runs", "Leads", "Per run", "Tier A", "Named decision-maker", "Named contacts", "Last run"].map((h) => <th key={h} className="whitespace-nowrap px-4 py-2">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sdrs.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-muted">No runs in this period.</td></tr>}
              {sdrs.map((s) => {
                const rs = all.filter((r) => r.sdr === s), ls = rs.flatMap((r) => r.leads);
                const nm = rs.reduce((n, r) => n + namedCompanies(r).size, 0);
                const ct = rs.reduce((n, r) => n + r.contacts.filter((c) => (c["First Name"] ?? "").trim()).length, 0);
                return (
                  <tr key={s} className={s === sdr ? "bg-canvas" : ""}>
                    <td className="px-4 py-2 font-medium"><Link className="text-steel hover:underline" href={q({ sdr: s })}>{s}</Link></td>
                    <td className="px-4 py-2 tabular-nums">{rs.length}</td>
                    <td className="px-4 py-2 tabular-nums">{ls.length}</td>
                    <td className="px-4 py-2 tabular-nums">{rs.length ? Math.round(ls.length / rs.length) : "–"}</td>
                    <td className="px-4 py-2 tabular-nums">{pct(ls.filter((l) => l["Lead Tier"] === "A").length, ls.length)}</td>
                    <td className="px-4 py-2 tabular-nums">{pct(nm, ls.length)}</td>
                    <td className="px-4 py-2 tabular-nums">{ct}</td>
                    <td className="whitespace-nowrap px-4 py-2">{rs[0]?.date ?? "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <details className="mt-5 rounded-lg border border-line bg-white">
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-navy">Leads per day as a table</summary>
        <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-canvas text-left text-xs uppercase text-muted"><tr><th className="px-4 py-2">Date</th><th className="px-4 py-2">Leads</th></tr></thead>
          <tbody className="divide-y divide-line">
            {[...dayList].reverse().filter((d) => byDay.get(d)).map((d) => <tr key={d}><td className="px-4 py-1.5">{d}</td><td className="px-4 py-1.5 tabular-nums">{byDay.get(d)}</td></tr>)}
          </tbody>
        </table>
        </div>
      </details>
    </div>
  );
}
