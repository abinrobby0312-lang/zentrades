import { sequences } from "@/lib/data";
import { Card, PageHeader, ChannelBadge, btnPrimary } from "@/components/ui";

export default function Sequences() {
  return (
    <div>
      <PageHeader title="Sequences" subtitle="Multi-step cadences. A reply pauses the sequence and creates a task." action={<button className={btnPrimary}>Create sequence</button>} />
      <div className="grid gap-5 lg:grid-cols-2">
        {sequences.map((s) => (
          <Card key={s.id} title={s.name} action={<span className="text-xs text-muted">{s.enrolled} enrolled</span>}>
            <div className="px-4 pt-3 text-xs text-muted">{s.audience}</div>
            <div className="grid grid-cols-3 gap-2 p-4 text-center">
              <div className="rounded bg-canvas p-2"><div className="text-lg font-semibold text-navy">{s.replyRate}%</div><div className="text-[11px] text-muted">Reply rate</div></div>
              <div className="rounded bg-canvas p-2"><div className="text-lg font-semibold text-navy">{s.meetings}</div><div className="text-[11px] text-muted">Meetings</div></div>
              <div className="rounded bg-canvas p-2"><div className="text-lg font-semibold text-navy">{s.steps.length}</div><div className="text-[11px] text-muted">Steps</div></div>
            </div>
            <ol className="border-t border-line">
              {s.steps.map((st, i) => (
                <li key={i} className="flex items-center gap-3 border-b border-line px-4 py-2 text-sm last:border-0">
                  <span className="w-12 shrink-0 text-xs text-muted">Day {st.day}</span>
                  <ChannelBadge channel={st.channel} />
                  <span className="truncate">{st.title}</span>
                </li>
              ))}
            </ol>
          </Card>
        ))}
      </div>
    </div>
  );
}
