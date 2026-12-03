import type { Stage, Channel } from "@/lib/data";

const stageColor: Record<Stage, string> = {
  Cold: "bg-slate-100 text-slate-700",
  Warm: "bg-amber-100 text-amber-800",
  Hot: "bg-orange-100 text-brand-dark",
  "AE bucket": "bg-emerald-100 text-emerald-800",
  Disqualified: "bg-rose-100 text-rose-700",
};

export function StageBadge({ stage }: { stage: Stage }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${stageColor[stage]}`}>{stage}</span>;
}

const chColor: Record<Channel, string> = {
  Call: "bg-steel/10 text-steel",
  Email: "bg-brand/10 text-brand-dark",
  LinkedIn: "bg-sky-100 text-sky-800",
};

export function ChannelBadge({ channel }: { channel: Channel }) {
  return <span className={`inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${chColor[channel]}`}>{channel}</span>;
}

export function Card({ title, action, children, className = "" }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-line bg-white ${className}`}>
      {title && (
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-navy">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-navy">{title}</h1>
        {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function BantDots({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" title={`BANT ${count}/4`}>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className={`h-2 w-2 rounded-full ${i < count ? "bg-brand" : "bg-line"}`} />
      ))}
    </span>
  );
}

export const btn = "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium";
export const btnPrimary = `${btn} bg-brand text-white hover:bg-brand-dark`;
export const btnGhost = `${btn} border border-line bg-white text-ink hover:bg-canvas`;
