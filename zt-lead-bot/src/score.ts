/** Rule-based fit 0-100, exactly as the skill's Scoring section. */
import type { Lead } from "./types.ts";

export function demandPoints(n: number): number {
  return n >= 20 ? 30 : n >= 10 ? 22 : n >= 5 ? 15 : n >= 1 ? 8 : 0;
}

export function scoreLead(l: Lead): void {
  const demand = demandPoints(l.recentReviews);
  const workflow = l.softwareVerify === "Confirmed" ? 8 : l.scanned ? 25 : 12;
  const residential = l.workMix === "Residential" ? 15 : l.workMix === "Residential & Commercial" ? 8 : 5;
  const named = l.personas.length > 0;
  const own = l.personas.some((p) => p.ownContact);
  const dm = own ? 10 : named ? 5 : 0;
  const contact = l.email ? 10 : l.phone ? 5 : 0;
  const trade = l.mainTrade === "Electrical" ? 10 : l.mainTrade ? 7 : 0;
  l.score = demand + workflow + residential + dm + contact + trade;
  l.tier = l.score >= 70 ? "A" : l.score >= 50 ? "B" : "C";
}

export const SCORING_RULES: string[][] = [
  ["Component", "Rule", "Points"],
  ["Demand (30)", "Reviews in ~60 days: 20+ / 10-19 / 5-9 / 1-4", "30 / 22 / 15 / 8"],
  ["Workflow (25)", "FSM confirmed by scan / scanned and none found / not confirmed", "8 / 25 / 12"],
  ["Residential fit (15)", "Residential / residential + commercial / not stated", "15 / 8 / 5"],
  ["Decision-maker reachable (10)", "Named DM with own email or direct number / named DM on company email/phone / none", "10 / 5 / 0"],
  ["Email listed (10)", "Email listed / phone only", "10 / 5"],
  ["Trade (10)", "Electrical / Plumbing / HVAC", "10 / 7 / 7"],
  ["Tiers", "A 70+, B 50-69, C under 50", ""],
];
