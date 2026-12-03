"use client";
import Link from "next/link";
import { useState } from "react";
import { companies as seed, STAGES, bantCount, type Stage } from "@/lib/data";
import { PageHeader, BantDots } from "./ui";

const hint: Record<Stage, string> = {
  Cold: "Raise awareness, check fit",
  Warm: "Build trust, discovery",
  Hot: "Confirm BANT",
  "AE bucket": "Handed to AE for demo",
  Disqualified: "Out of ICP or no fit",
};

export default function Pipeline() {
  const [rows, setRows] = useState(seed.map((c) => ({ ...c })));
  const [drag, setDrag] = useState<string | null>(null);

  function drop(stage: Stage) {
    if (!drag) return;
    setRows((r) => r.map((c) => {
      if (c.id !== drag) return c;
      if (stage === "AE bucket" && bantCount(c.bant) < 4) return c;
      return { ...c, stage };
    }));
    setDrag(null);
  }

  return (
    <div>
      <PageHeader title="Pipeline" subtitle="Drag a card to change stage. AE bucket needs full BANT." />
      <div className="flex gap-3 overflow-x-auto pb-4">
        {STAGES.map((s) => {
          const col = rows.filter((c) => c.stage === s);
          return (
            <div key={s} onDragOver={(e) => e.preventDefault()} onDrop={() => drop(s)} className="w-64 shrink-0 rounded-lg border border-line bg-white/60">
              <div className="border-b border-line px-3 py-2">
                <div className="flex items-center justify-between text-sm font-semibold text-navy">{s}<span className="rounded-full bg-canvas px-2 text-xs text-muted">{col.length}</span></div>
                <div className="text-[11px] text-muted">{hint[s]}</div>
              </div>
              <div className="min-h-40 space-y-2 p-2">
                {col.map((c) => (
                  <div key={c.id} draggable onDragStart={() => setDrag(c.id)} className="cursor-grab rounded-md border border-line bg-white p-3 shadow-sm active:cursor-grabbing">
                    <Link href={`/companies/${c.id}`} className="text-sm font-medium text-steel hover:text-brand">{c.name}</Link>
                    <div className="mt-0.5 text-xs text-muted">{c.trade} · {c.techs} techs · {c.state}</div>
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <span className="text-muted">{c.currentSoftware}</span>
                      <BantDots count={bantCount(c.bant)} />
                    </div>
                    <div className="mt-2 border-t border-line pt-2 text-[11px] text-ink">{c.nextStep}</div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
