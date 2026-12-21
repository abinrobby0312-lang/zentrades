import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getRun, publicOrigin } from "@/lib/leadbot";
import { RunExport } from "../../../run-export";
import { Card, PageHeader, btnGhost } from "@/components/ui";

export const dynamic = "force-dynamic";

const COLS = ["Company name", "Phone Number", "Email", "City", "State/Region", "Industry they are from?", "Employee Size", "Using competitor's product", "Recent Reviews (60d)", "Lead Tier", "Lead Score", "IST Call Block"];

export default async function Run({ params }: { params: Promise<{ date: string; run: string }> }) {
  const { date, run } = await params;
  const r = await getRun(`${date}/${run}`);
  if (!r) notFound();
  const origin = publicOrigin(await headers());
  return (
    <div>
      <PageHeader title={`${r.sdr} · ${r.date}`} subtitle={`${r.leads.length} leads · uploaded ${r.uploadedAt.slice(0, 16).replace("T", " ")} UTC`}
        action={<Link href={`/lead-bot?sdr=${encodeURIComponent(r.sdr)}`} className={btnGhost}>All of {r.sdr}&apos;s runs</Link>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Files" className="lg:col-span-1" action={<span><RunExport origin={origin} run={r.id} /></span>}>
          <ul className="divide-y divide-line text-sm">
            {r.files.map((f) => (
              <li key={f.pathname} className="flex items-center justify-between px-4 py-2">
                <a className="text-steel hover:underline" href={`/lead-bot/files/${f.pathname}`}>{f.name}</a>
                <span className="text-xs text-muted">{Math.max(1, Math.round(f.size / 1024))} KB</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-line px-4 py-3 text-xs text-muted">Import the companies CSV first, then contacts. They link by Company Domain Name. &quot;Sheets&quot; copies a formula: paste it in cell A1 of a new Google Sheet to pull this run&apos;s leads.</p>
        </Card>
        <Card title="Run summary" className="lg:col-span-2">
          <pre className="whitespace-pre-wrap p-4 text-xs leading-relaxed text-ink">{r.summary}</pre>
        </Card>
      </div>
      <Card title="Leads" className="mt-5">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-canvas text-left text-xs uppercase text-muted"><tr>{COLS.map((c) => <th key={c} className="whitespace-nowrap px-3 py-2">{c}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {r.leads.map((l, i) => (
                <tr key={i} className="align-top">
                  {COLS.map((c) => <td key={c} className="px-3 py-2">{c === "Company name" ? <><div className="font-medium text-navy">{l[c]}</div><a className="text-xs text-steel" href={l["Website URL"]} target="_blank" rel="noreferrer">{l["Company Domain Name"]}</a></> : l[c]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title={`Decision-makers (${r.contacts.length})`} className="mt-5">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-canvas text-left text-xs uppercase text-muted"><tr>{["Name", "Title", "Company", "Email", "Phone", "Source"].map((c) => <th key={c} className="px-3 py-2">{c}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {r.contacts.map((c, i) => (
                <tr key={i}>
                  <td className="px-3 py-2 font-medium text-navy">{c["First Name"]} {c["Last Name"]}</td>
                  <td className="px-3 py-2">{c["Job Title"]}</td>
                  <td className="px-3 py-2">{c["Company Name"]}</td>
                  <td className="px-3 py-2">{c["Email"]}</td>
                  <td className="whitespace-nowrap px-3 py-2">{c["Phone Number"]}</td>
                  <td className="px-3 py-2 text-xs text-muted">{c["Contact Source"] ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
