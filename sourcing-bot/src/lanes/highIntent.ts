/**
 * Lane 4 — "High Intent": new brands showing pain — ad spend, rebranding, scaling/expansion,
 * marketplace hiring (OB System.MD lead source 4; research via the SC Intel agent).
 * Input: signal sheets saved as high_intent*.csv, one row per signal:
 *   Brand, Website, Country, Category, Signal Type, Signal Note, Signal URL, Signal Date, ...
 * Every signal must carry a proof URL — unproven signals are not counted.
 */
import { pick } from "../csv.ts";
import type { Account, Config, Rejection, Signal } from "../types.ts";
import { baseFromRow, collapseByBrand, loadLaneFiles } from "./common.ts";

export const SIGNAL_WEIGHTS: Record<Signal["type"], number> = {
  "hiring": 10,
  "ad-spend": 10,
  "rebrand": 8,
  "expansion": 8,
  "marketplace-launch": 8,
  "funding": 6,
  "other": 3,
};

export function signalType(raw: string): Signal["type"] {
  const v = raw.toLowerCase();
  if (/hir|job|role|recruit/.test(v)) return "hiring";
  if (/ad|acos|tacos|ppc|spend/.test(v)) return "ad-spend";
  if (/rebrand|brand refresh|new packaging/.test(v)) return "rebrand";
  if (/expan|scal|new market|international|retail/.test(v)) return "expansion";
  if (/launch|marketplace|amazon/.test(v)) return "marketplace-launch";
  if (/fund|raise|invest/.test(v)) return "funding";
  return "other";
}

/** Sum of weights, counting each signal type once (repeat signals don't stack). */
export function signalScore(signals: Signal[]): number {
  const types = new Set(signals.filter((s) => s.url).map((s) => s.type));
  let total = 0;
  for (const t of types) total += SIGNAL_WEIGHTS[t];
  return Math.min(total, 30);
}

export function sourceHighIntent(dir: string, cfg: Config, rejects: Rejection[]): Account[] {
  const out: Account[] = [];
  for (const input of loadLaneFiles(dir, "high_intent")) {
    for (const row of input.rows) {
      const a = baseFromRow(row, "HIGH_INTENT", cfg, input.fileCountry);
      const note = pick(row, "Signal Note", "Trigger", "Recent Trigger", "Trigger / Pain Notes");
      const url = pick(row, "Signal URL", "Proof URL", "Intent Proof URL");
      if (note) {
        a.signals.push({
          type: signalType(pick(row, "Signal Type") || note),
          note, url, date: pick(row, "Signal Date", "Trigger Date"),
        });
      }
      out.push(a);
    }
  }
  const min = cfg.lanes.HIGH_INTENT.minSignalScore;
  return collapseByBrand(out).filter((a) => {
    const s = signalScore(a.signals);
    if (s < min) {
      rejects.push({ lane: "HIGH_INTENT", brand: a.brand, reason: `Signal score ${s} < ${min} (needs proof URLs)` });
      return false;
    }
    for (const sig of a.signals) if (sig.url) a.notes.push(`${sig.type}: ${sig.note}${sig.date ? ` (${sig.date})` : ""}`);
    return true;
  });
}
