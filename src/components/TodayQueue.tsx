"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { tasks as seed, companyById, contactById, localTime, talkTracks, decisionMakerHint, bantCount, type Task } from "@/lib/data";
import { Card, ChannelBadge, StageBadge, BantDots, PageHeader, btnPrimary, btnGhost } from "./ui";

const TARGETS = { calls: 60, emails: 40, connects: 8, meetings: 2 };

export default function TodayQueue() {
  const [now, setNow] = useState<Date | null>(null);
  const [done, setDone] = useState<Record<string, string>>({});
  const [sel, setSel] = useState<string>(seed[0].id);
  const [filter, setFilter] = useState<"All" | "Call" | "Email" | "LinkedIn">("All");
  const [log, setLog] = useState({ calls: 23, emails: 17, connects: 3, meetings: 1 });

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  const queue = useMemo(() => {
    const rank = (t: Task) => {
      const c = companyById(t.companyId);
      const lt = now ? localTime(c.tz, now) : { inHours: true };
      return (t.due === "Overdue" ? 0 : t.due === "Today" ? 10 : 20) + (lt.inHours ? 0 : 5) + (c.stage === "Hot" ? -2 : 0);
    };
    return seed.filter((t) => filter === "All" || t.channel === filter).sort((a, b) => rank(a) - rank(b));
  }, [now, filter]);

  const task = seed.find((t) => t.id === sel)!;
  const company = companyById(task.companyId);
  const contact = contactById(task.contactId);
  const open = queue.filter((t) => !done[t.id]);

  function complete(id: string, outcome: string) {
    const t = seed.find((x) => x.id === id)!;
    setDone((d) => ({ ...d, [id]: outcome }));
    setLog((l) => ({
      ...l,
      calls: l.calls + (t.channel === "Call" ? 1 : 0),
      emails: l.emails + (t.channel === "Email" ? 1 : 0),
      connects: l.connects + (outcome === "Connected" ? 1 : 0),
      meetings: l.meetings + (outcome === "Meeting booked" ? 1 : 0),
    }));
    const next = open.find((x) => x.id !== id);
    if (next) setSel(next.id);
  }

  const ist = now ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(now) : "";

  return (
    <div>
      <PageHeader title="Today" subtitle={`${open.length} tasks left · India time ${ist} · US calling window 7:30 PM – 6:30 AM IST`} />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([
          ["Calls", log.calls, TARGETS.calls],
          ["Emails", log.emails, TARGETS.emails],
          ["Connects", log.connects, TARGETS.connects],
          ["Meetings booked", log.meetings, TARGETS.meetings],
        ] as const).map(([label, v, target]) => (
          <div key={label} className="rounded-lg border border-line bg-white p-4">
            <div className="text-xs font-medium uppercase tracking-wide text-muted">{label}</div>
            <div className="mt-1 text-2xl font-semibold text-navy">{v}<span className="text-sm font-normal text-muted"> / {target}</span></div>
            <div className="mt-2 h-1.5 rounded bg-canvas"><div className="h-1.5 rounded bg-brand" style={{ width: `${Math.min(100, (v / target) * 100)}%` }} /></div>
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
        <Card title="Task queue" action={
          <div className="flex gap-1">
            {(["All", "Call", "Email", "LinkedIn"] as const).map((f) => (
              <button key={f} onClick={() => setFilter(f)} className={`rounded px-2 py-1 text-xs ${filter === f ? "bg-navy text-white" : "text-muted hover:bg-canvas"}`}>{f}</button>
            ))}
          </div>
        }>
          <ul className="divide-y divide-line">
            {queue.map((t) => {
              const c = companyById(t.companyId);
              const p = contactById(t.contactId);
              const lt = now ? localTime(c.tz, now) : null;
              const isDone = !!done[t.id];
              return (
                <li key={t.id}>
                  <button onClick={() => setSel(t.id)} className={`flex w-full items-start gap-3 px-4 py-3 text-left ${sel === t.id ? "bg-brand-soft" : "hover:bg-canvas"} ${isDone ? "opacity-50" : ""}`}>
                    <div className="pt-0.5"><ChannelBadge channel={t.channel} /></div>
                    <div className="min-w-0 flex-1">
                      <div className={`truncate text-sm font-medium text-navy ${isDone ? "line-through" : ""}`}>{t.title}</div>
                      <div className="truncate text-xs text-muted">{p.name} · {c.name} · {c.trade}</div>
                      {t.sequence && <div className="mt-0.5 text-[11px] text-muted">{t.sequence} · {t.step}</div>}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className={`text-xs font-medium ${t.due === "Overdue" ? "text-rose-600" : "text-muted"}`}>{isDone ? done[t.id] : t.due}</div>
                      {lt && <div className={`mt-0.5 text-[11px] ${lt.inHours ? "text-emerald-700" : "text-muted"}`}>{lt.label} {c.state}{lt.inHours ? " · open" : ""}</div>}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card className="self-start lg:sticky lg:top-20">
          <div className="border-b border-line p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Link href={`/companies/${company.id}`} className="text-base font-semibold text-navy hover:text-brand">{company.name}</Link>
                <div className="text-xs text-muted">{company.trade} · {company.techs} techs · {company.city}, {company.state}</div>
              </div>
              <StageBadge stage={company.stage} />
            </div>
            <div className="mt-3 rounded-md bg-canvas p-3 text-sm">
              <div className="font-medium text-navy">{contact.name} <span className="font-normal text-muted">· {contact.title}</span></div>
              <div className="mt-1 text-xs text-muted">{contact.phone} · {contact.email}</div>
              <div className="mt-1 text-xs text-steel">{decisionMakerHint(company.size)}</div>
            </div>
          </div>
          <div className="space-y-3 p-4 text-sm">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Next step</div>
              <div>{task.title}</div>
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Talk track · on {company.currentSoftware}</div>
              <p className="text-ink">{talkTracks[company.currentSoftware] ?? talkTracks.None}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">BANT</span>
              <BantDots count={bantCount(company.bant)} />
              <span className="text-xs text-muted">{bantCount(company.bant)}/4</span>
            </div>
          </div>
          <div className="border-t border-line p-4">
            {task.channel === "Call" ? (
              <div className="flex flex-wrap gap-2">
                <a href={`tel:${contact.phone}`} className={btnPrimary}>Call {contact.name.split(" ")[0]}</a>
                {["Connected", "Voicemail", "No answer", "Meeting booked"].map((o) => (
                  <button key={o} onClick={() => complete(task.id, o)} className={btnGhost}>{o}</button>
                ))}
              </div>
            ) : task.channel === "Email" ? (
              <div className="flex flex-wrap gap-2">
                <button onClick={() => complete(task.id, "Sent")} className={btnPrimary}>Send email</button>
                <button onClick={() => complete(task.id, "Skipped")} className={btnGhost}>Skip</button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button onClick={() => complete(task.id, "Done")} className={btnPrimary}>Mark done</button>
                <button onClick={() => complete(task.id, "Skipped")} className={btnGhost}>Skip</button>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
