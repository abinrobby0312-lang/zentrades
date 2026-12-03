"use client";
import Link from "next/link";
import { useState } from "react";
import { companyById, contacts, activities, tasks, talkTracks, decisionMakerHint, STAGES, type Bant, type Stage } from "@/lib/data";
import { Card, StageBadge, ChannelBadge, btnPrimary, btnGhost } from "./ui";

const bantLabels: [keyof Bant, string, string][] = [
  ["budget", "Budget", "Can they pay for it?"],
  ["authority", "Authority", "Is this the decision maker?"],
  ["need", "Need", "Is the pain real and ours to solve?"],
  ["timeline", "Timeline", "When do they want it fixed?"],
];

export default function CompanyRecord({ id }: { id: string }) {
  const c = companyById(id);
  const [stage, setStage] = useState<Stage>(c.stage);
  const [bant, setBant] = useState<Bant>(c.bant);
  const [note, setNote] = useState("");
  const [feed, setFeed] = useState(activities.filter((a) => a.companyId === id));
  const people = contacts.filter((p) => p.companyId === id);
  const open = tasks.filter((t) => t.companyId === id);
  const bantDone = Object.values(bant).every(Boolean);

  function move(s: Stage) {
    if (s === "AE bucket" && !bantDone) return;
    setStage(s);
    setFeed((f) => [{ id: crypto.randomUUID(), companyId: id, type: "Stage", when: "Just now", summary: `Stage changed ${stage} → ${s}` }, ...f]);
  }

  return (
    <div>
      <div className="mb-4 text-sm text-muted"><Link href="/companies" className="hover:text-brand">Companies</Link> / {c.name}</div>
      <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)_300px]">
        {/* Left: properties */}
        <Card className="self-start">
          <div className="border-b border-line p-4">
            <div className="grid h-12 w-12 place-items-center rounded-lg bg-brand-soft text-lg font-bold text-brand">{c.name[0]}</div>
            <h1 className="mt-2 text-lg font-semibold text-navy">{c.name}</h1>
            <div className="text-xs text-muted">{c.domain}</div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={btnGhost}>Note</button><button className={btnGhost}>Email</button><button className={btnGhost}>Call</button><button className={btnGhost}>Task</button>
            </div>
          </div>
          <dl className="space-y-3 p-4 text-sm">
            {([
              ["Trade", c.trade], ["Technicians", `${c.techs} (${c.size} band)`], ["Work mix", c.segment], ["Current software", c.currentSoftware],
              ["Accounting", c.accounting], ["Location", `${c.city}, ${c.state}`], ["Lead source", c.source], ["Who decides", decisionMakerHint(c.size)],
            ] as const).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="text-navy">{v}</dd></div>
            ))}
            {c.industrial && <div className="rounded bg-rose-50 p-2 text-xs text-rose-700">Industrial contractor: outside ZenTrades ICP.</div>}
          </dl>
        </Card>

        {/* Centre: stage + timeline */}
        <div className="space-y-5 min-w-0">
          <Card>
            <div className="p-4">
              <div className="mb-3 flex items-center justify-between"><span className="text-sm font-semibold text-navy">Lead stage</span><StageBadge stage={stage} /></div>
              <div className="grid grid-cols-5 gap-1">
                {STAGES.map((s) => {
                  const locked = s === "AE bucket" && !bantDone;
                  return (
                    <button key={s} onClick={() => move(s)} disabled={locked} title={locked ? "Complete BANT first" : ""}
                      className={`rounded px-2 py-2 text-xs font-medium ${stage === s ? "bg-brand text-white" : locked ? "bg-canvas text-muted/50 cursor-not-allowed" : "bg-canvas text-ink hover:bg-line"}`}>{s}</button>
                  );
                })}
              </div>
              {!bantDone && <p className="mt-2 text-xs text-muted">AE bucket unlocks when all four BANT boxes are ticked.</p>}
            </div>
          </Card>

          <Card title="Activity">
            <div className="border-b border-line p-4">
              <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Log a call outcome or note…" className="h-20 w-full rounded-md border border-line p-2 text-sm outline-none focus:border-steel" />
              <div className="mt-2 flex justify-end">
                <button className={btnPrimary} onClick={() => { if (!note.trim()) return; setFeed((f) => [{ id: crypto.randomUUID(), companyId: id, type: "Note", when: "Just now", summary: note }, ...f]); setNote(""); }}>Save note</button>
              </div>
            </div>
            <ol className="divide-y divide-line">
              {feed.length === 0 && <li className="p-4 text-sm text-muted">No activity yet.</li>}
              {feed.map((a) => (
                <li key={a.id} className="flex gap-3 p-4 text-sm">
                  <span className="mt-0.5 w-16 shrink-0 text-xs font-semibold uppercase text-steel">{a.type}</span>
                  <div className="min-w-0"><p>{a.summary}</p><p className="mt-0.5 text-xs text-muted">{a.when}</p></div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        {/* Right: BANT, contacts, tasks */}
        <div className="space-y-5 self-start">
          <Card title="BANT">
            <ul className="p-2">
              {bantLabels.map(([k, label, q]) => (
                <li key={k}>
                  <label className="flex cursor-pointer items-start gap-3 rounded p-2 hover:bg-canvas">
                    <input type="checkbox" className="mt-1 accent-[#E8611A]" checked={bant[k]} onChange={(e) => setBant({ ...bant, [k]: e.target.checked })} />
                    <span><span className="text-sm font-medium text-navy">{label}</span><span className="block text-xs text-muted">{q}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          </Card>
          <Card title={`Contacts (${people.length})`}>
            <ul className="divide-y divide-line">
              {people.map((p) => (
                <li key={p.id} className="p-3 text-sm">
                  <div className="font-medium text-navy">{p.name} {p.decisionMaker && <span className="ml-1 rounded bg-emerald-50 px-1 text-[10px] text-emerald-700">DM</span>}</div>
                  <div className="text-xs text-muted">{p.title} · {p.phone}</div>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Open tasks">
            <ul className="divide-y divide-line">
              {open.length === 0 && <li className="p-3 text-sm text-muted">None</li>}
              {open.map((t) => (
                <li key={t.id} className="flex items-start gap-2 p-3 text-sm"><ChannelBadge channel={t.channel} /><span>{t.title}<span className="block text-xs text-muted">{t.due}</span></span></li>
              ))}
            </ul>
          </Card>
          <Card title="Talk track">
            <p className="p-4 text-sm">{talkTracks[c.currentSoftware] ?? talkTracks.None}</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
