/** Intent (skill step 4): Google reviews sorted Newest, read in Chromium. Count those inside the window. */
import type { Config, Lead, Review } from "../types.ts";
import { daysBetween } from "../normalize.ts";

/** Count reviews inside the intent window; '+' when every loaded review was recent (skill hard rule). */
export function applyIntent(l: Lead, reviews: Review[], today: Date, cfg: Config): void {
  l.reviews = reviews;
  const fresh = reviews.filter((r) => daysBetween(today, new Date(r.date)) <= cfg.intentWindowDays);
  l.recentReviews = fresh.length;
  l.recentPlus = reviews.length > 0 && fresh.length === reviews.length;
  l.latestReview = [...reviews].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
}
