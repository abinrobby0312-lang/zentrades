"use client";
import Link from "next/link";
import { useState } from "react";
import { companies, bantCount, type Trade } from "@/lib/data";
import { Card, PageHeader, StageBadge, BantDots, btnPrimary } from "./ui";

const trades: ("All" | Trade)[] = ["All", "Fire & life safety", "HVAC", "Electrical", "Plumbing"];

export default function CompaniesTable() {
  const [trade, setTrade] = useState<(typeof trades)[number]>("All");
  const [icpOnly, setIcpOnly] = useState(true);
  const rows = companies.filter((c) => (trade === "All" || c.trade === trade) && (!icpOnly || !c.industrial));
  return (
    <div>
      <PageHeader title="Companies" subtitle={`${rows.length} of ${companies.length} records`} action={<button className={btnPrimary}>Create company</button>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {trades.map((t) => (
          <button key={t} onClick={() => setTrade(t)} className={`rounded-full border px-3 py-1 text-xs ${trade === t ? "border-navy bg-navy text-white" : "border-line bg-white text-ink"}`}>{t}</button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={icpOnly} onChange={(e) => setIcpOnly(e.target.checked)} /> Hide out-of-ICP (industrial)
        </label>
      </div>
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-canvas text-left text-xs uppercase tracking-wide text-muted">
              <tr><th className="px-4 py-2">Company</th><th className="px-4 py-2">Trade</th><th className="px-4 py-2">Techs</th><th className="px-4 py-2">Current software</th><th className="px-4 py-2">Accounting</th><th className="px-4 py-2">Location</th><th className="px-4 py-2">Stage</th><th className="px-4 py-2">BANT</th><th className="px-4 py-2">Last touch</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((c) => (
                <tr key={c.id} className="hover:bg-canvas">
                  <td className="px-4 py-2.5"><Link href={`/companies/${c.id}`} className="font-medium text-steel hover:text-brand">{c.name}</Link>{c.industrial && <span className="ml-2 rounded bg-rose-50 px-1.5 text-[10px] text-rose-700">Industrial</span>}</td>
                  <td className="px-4 py-2.5">{c.trade}</td>
                  <td className="px-4 py-2.5">{c.techs}</td>
                  <td className="px-4 py-2.5">{c.currentSoftware}</td>
                  <td className="px-4 py-2.5 text-muted">{c.accounting}</td>
                  <td className="px-4 py-2.5 text-muted">{c.city}, {c.state}</td>
                  <td className="px-4 py-2.5"><StageBadge stage={c.stage} /></td>
                  <td className="px-4 py-2.5"><BantDots count={bantCount(c.bant)} /></td>
                  <td className="px-4 py-2.5 text-muted">{c.lastTouch}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
