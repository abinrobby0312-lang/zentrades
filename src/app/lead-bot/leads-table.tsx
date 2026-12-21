"use client";
/** The leads list with search, tier and trade filters, and sortable columns. */
import Link from "next/link";
import { useMemo, useState } from "react";

type Lead = Record<string, string>;
const tierColor: Record<string, string> = { A: "bg-emerald-100 text-emerald-800", B: "bg-amber-100 text-amber-800", C: "bg-slate-100 text-slate-700" };

const COLS: { key: string; label: string; get: (l: Lead) => string | number }[] = [
  { key: "date", label: "Date", get: (l) => l._date },
  { key: "sdr", label: "SDR", get: (l) => l._sdr },
  { key: "company", label: "Company", get: (l) => l["Company name"]?.toLowerCase() ?? "" },
  { key: "industry", label: "Industry", get: (l) => l["Industry they are from?"] ?? "" },
  { key: "location", label: "Location", get: (l) => `${l["State/Region"]} ${l["City"]}` },
  { key: "tier", label: "Tier", get: (l) => Number(l["Lead Score"]) || 0 },
  { key: "reviews", label: "Reviews 60d", get: (l) => parseInt(l["Recent Reviews (60d)"] ?? "", 10) || 0 },
  { key: "software", label: "Software", get: (l) => l["Using competitor's product"] || "" },
  { key: "phone", label: "Phone", get: () => "" },
];

const trade = (l: Lead) => {
  const i = (l["Industry they are from?"] ?? "").toLowerCase();
  return i.includes("hvac") ? "HVAC" : i.includes("plumb") ? "Plumbing" : i.includes("electric") ? "Electrical" : "Other";
};

export function LeadsTable({ rows }: { rows: Lead[] }) {
  const [q, setQ] = useState("");
  const [tier, setTier] = useState("");
  const [tr, setTr] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: "date", dir: -1 });

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const col = COLS.find((c) => c.key === sort.key)!;
    return rows
      .filter((l) => !tier || l["Lead Tier"] === tier)
      .filter((l) => !tr || trade(l) === tr)
      .filter((l) => !needle || [l["Company name"], l["Company Domain Name"], l["City"], l["State/Region"], l._sdr, l["Phone Number"]].some((v) => v?.toLowerCase().includes(needle)))
      .sort((a, b) => { const x = col.get(a), y = col.get(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [rows, q, tier, tr, sort]);

  const chip = (on: boolean) => `rounded-full px-3 py-1 text-xs font-medium ${on ? "bg-navy text-white" : "border border-line bg-white text-ink hover:bg-canvas"}`;
  const head = (c: typeof COLS[0]) => c.key === "phone" ? c.label : (
    <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-navy"
      onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? (s.dir === 1 ? -1 : 1) : c.key === "company" || c.key === "sdr" ? 1 : -1 }))}>
      {c.label}{sort.key === c.key && <span aria-hidden>{sort.dir === 1 ? "▲" : "▼"}</span>}
    </button>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company, city, phone…"
          className="w-64 rounded-md border border-line px-3 py-1.5 text-sm outline-none focus:border-steel" />
        <span className="ml-2 text-xs text-muted">Tier</span>
        {["", "A", "B", "C"].map((t) => <button key={t || "all"} type="button" className={chip(tier === t)} onClick={() => setTier(t)}>{t || "All"}</button>)}
        <span className="ml-2 text-xs text-muted">Trade</span>
        {["", "Electrical", "Plumbing", "HVAC"].map((t) => <button key={t || "all"} type="button" className={chip(tr === t)} onClick={() => setTr(t)}>{t || "All"}</button>)}
        <span className="ml-auto text-xs text-muted">{shown.length} of {rows.length}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-canvas text-left text-xs uppercase text-muted">
            <tr>{COLS.map((c) => <th key={c.key} className="whitespace-nowrap px-4 py-2">{head(c)}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.length === 0 && <tr><td colSpan={COLS.length} className="px-4 py-6 text-center text-muted">{rows.length ? "No leads match." : "Nothing yet."}</td></tr>}
            {shown.map((l, i) => (
              <tr key={`${l._run}-${i}`} className="hover:bg-canvas/60">
                <td className="whitespace-nowrap px-4 py-2">{l._date}</td>
                <td className="whitespace-nowrap px-4 py-2">{l._sdr}</td>
                <td className="px-4 py-2"><Link className="font-medium text-steel hover:underline" href={`/lead-bot/runs/${l._run}`}>{l["Company name"]}</Link><div className="text-xs text-muted">{l["Company Domain Name"]}</div></td>
                <td className="px-4 py-2">{l["Industry they are from?"]}</td>
                <td className="whitespace-nowrap px-4 py-2">{l["City"]}, {l["State/Region"]}</td>
                <td className="px-4 py-2"><span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${tierColor[l["Lead Tier"]] ?? ""}`}>{l["Lead Tier"]} {l["Lead Score"]}</span></td>
                <td className="px-4 py-2">{l["Recent Reviews (60d)"]}</td>
                <td className="px-4 py-2">{l["Using competitor's product"] || <span className="text-muted">{l["Software Verify"]}</span>}</td>
                <td className="whitespace-nowrap px-4 py-2">{l["Phone Number"] ? <a className="text-steel hover:underline" href={`tel:${l["Phone Number"].replace(/[^\d+]/g, "")}`}>{l["Phone Number"]}</a> : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
