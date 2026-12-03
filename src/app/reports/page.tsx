import { companies, STAGES, sequences } from "@/lib/data";
import { Card, PageHeader } from "@/components/ui";

const week = [
  { d: "Mon", calls: 52, connects: 6 }, { d: "Tue", calls: 61, connects: 9 }, { d: "Wed", calls: 48, connects: 5 },
  { d: "Thu", calls: 58, connects: 8 }, { d: "Fri", calls: 23, connects: 3 },
];

export default function Reports() {
  const max = Math.max(...week.map((w) => w.calls));
  const byStage = STAGES.map((s) => ({ s, n: companies.filter((c) => c.stage === s).length }));
  const trades = ["Fire & life safety", "HVAC", "Electrical", "Plumbing"].map((t) => ({ t, n: companies.filter((c) => c.trade === t).length }));
  return (
    <div>
      <PageHeader title="Reports" subtitle="This week · sample data" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Calls and connects by day">
          <div className="flex h-56 items-end gap-4 p-4">
            {week.map((w) => (
              <div key={w.d} className="flex flex-1 flex-col items-center gap-1">
                <div className="flex w-full items-end justify-center gap-1" style={{ height: 170 }}>
                  <div className="w-1/3 rounded-t bg-steel" style={{ height: `${(w.calls / max) * 100}%` }} title={`${w.calls} calls`} />
                  <div className="w-1/3 rounded-t bg-brand" style={{ height: `${(w.connects / max) * 100}%` }} title={`${w.connects} connects`} />
                </div>
                <div className="text-xs text-muted">{w.d}</div>
              </div>
            ))}
          </div>
          <div className="flex gap-4 px-4 pb-4 text-xs text-muted"><span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-steel" />Calls</span><span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-brand" />Connects</span></div>
        </Card>
        <Card title="Funnel">
          <ul className="space-y-3 p-4">
            {byStage.map(({ s, n }) => (
              <li key={s} className="text-sm">
                <div className="flex justify-between"><span>{s}</span><span className="font-medium text-navy">{n}</span></div>
                <div className="mt-1 h-2 rounded bg-canvas"><div className="h-2 rounded bg-brand" style={{ width: `${(n / companies.length) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Sequence performance">
          <table className="w-full text-sm">
            <thead className="bg-canvas text-left text-xs uppercase text-muted"><tr><th className="px-4 py-2">Sequence</th><th className="px-4 py-2">Enrolled</th><th className="px-4 py-2">Reply</th><th className="px-4 py-2">Meetings</th></tr></thead>
            <tbody className="divide-y divide-line">
              {sequences.map((s) => <tr key={s.id}><td className="px-4 py-2">{s.name}</td><td className="px-4 py-2">{s.enrolled}</td><td className="px-4 py-2">{s.replyRate}%</td><td className="px-4 py-2">{s.meetings}</td></tr>)}
            </tbody>
          </table>
        </Card>
        <Card title="Companies by trade">
          <ul className="space-y-3 p-4">
            {trades.map(({ t, n }) => (
              <li key={t} className="text-sm">
                <div className="flex justify-between"><span>{t}</span><span className="font-medium text-navy">{n}</span></div>
                <div className="mt-1 h-2 rounded bg-canvas"><div className="h-2 rounded bg-steel" style={{ width: `${(n / companies.length) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
