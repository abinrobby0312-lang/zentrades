/**
 * Google Places replaces "Google Maps + city" browsing (skill step 1).
 *  - Text Search (Places API New) finds businesses: name, address, phone, website, Maps link, hours.
 *  - Place Details (legacy endpoint, reviews_sort=newest) returns the 5 NEWEST reviews for intent.
 * Google only ever returns 5 reviews, so the 60-day count tops out at "5+" — see README.
 */
import type { Config, FetchFn, Lead, Review, Trade } from "../types.ts";
import { blankLead, } from "../types.ts";
import { normDomain, daysBetween } from "../normalize.ts";

const FIELDS = [
  "places.id", "places.displayName", "places.formattedAddress", "places.addressComponents",
  "places.nationalPhoneNumber", "places.websiteUri", "places.googleMapsUri", "places.types",
  "places.userRatingCount", "places.regularOpeningHours", "places.businessStatus", "nextPageToken",
].join(",");

export async function searchPlaces(
  term: string, city: string, state: string, key: string, fetchFn: FetchFn, maxPages = 3,
): Promise<any[]> {
  const out: any[] = [];
  let pageToken = "";
  for (let p = 0; p < maxPages; p++) {
    const r = await fetchFn("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": FIELDS },
      body: JSON.stringify({ textQuery: `${term} in ${city}, ${state}`, pageSize: 20, ...(pageToken ? { pageToken } : {}) }),
    });
    if (!r.ok) throw new Error(`Places search HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const body = await r.json();
    out.push(...(body.places ?? []));
    pageToken = body.nextPageToken ?? "";
    if (!pageToken) break;
  }
  return out;
}

function comp(p: any, type: string, short = true): string {
  const c = (p.addressComponents ?? []).find((x: any) => (x.types ?? []).includes(type));
  return c ? (short ? c.shortText : c.longText) ?? "" : "";
}

export function is24h(p: any): "Yes" | "No" | "Not Captured" {
  const h = p.regularOpeningHours;
  if (!h) return "Not Captured";
  const periods = h.periods ?? [];
  if (periods.length === 1 && periods[0].open && !periods[0].close) return "Yes";
  const desc: string[] = h.weekdayDescriptions ?? [];
  if (desc.length === 7 && desc.every((d) => /open 24 hours/i.test(d))) return "Yes";
  return "No";
}

export function leadFromPlace(p: any, metro: string): Lead {
  const l = blankLead();
  l.name = p.displayName?.text ?? "";
  l.placeId = p.id ?? "";
  l.website = p.websiteUri ?? "";
  l.domain = normDomain(l.website);
  l.phone = p.nationalPhoneNumber ?? "";
  const num = comp(p, "street_number");
  const route = comp(p, "route", false);
  l.street = [num, route].filter(Boolean).join(" ");
  l.city = comp(p, "locality", false) || comp(p, "postal_town", false);
  l.state = comp(p, "administrative_area_level_1");
  l.postal = comp(p, "postal_code");
  const country = comp(p, "country");
  l.country = country === "US" ? "United States" : country === "CA" ? "Canada" : "";
  l.mapsUrl = p.googleMapsUri ?? "";
  l.types = p.types ?? [];
  l.reviewCount = p.userRatingCount ?? null;
  l.open24 = is24h(p);
  l.source = "Google";
  l.metro = metro;
  if (p.businessStatus && p.businessStatus !== "OPERATIONAL") l.notes.push(`Maps status ${p.businessStatus}`);
  return l;
}

export async function newestReviews(placeId: string, key: string, fetchFn: FetchFn): Promise<Review[]> {
  const q = new URLSearchParams({ place_id: placeId, fields: "reviews", reviews_sort: "newest", key });
  const r = await fetchFn(`https://maps.googleapis.com/maps/api/place/details/json?${q}`);
  if (!r.ok) return [];
  const body = await r.json();
  return (body.result?.reviews ?? []).map((rv: any) => ({
    date: new Date((rv.time ?? 0) * 1000).toISOString().slice(0, 10),
    text: rv.text ?? "",
  }));
}

/** Count reviews inside the intent window; '+' when every loaded review was recent (skill hard rule). */
export function applyIntent(l: Lead, reviews: Review[], today: Date, cfg: Config): void {
  l.reviews = reviews;
  const fresh = reviews.filter((r) => daysBetween(today, new Date(r.date)) <= cfg.intentWindowDays);
  l.recentReviews = fresh.length;
  l.recentPlus = reviews.length > 0 && fresh.length === reviews.length;
  l.latestReview = [...reviews].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
}

export function searchTermsFor(trade: Trade, cfg: Config): string[] {
  return cfg.searchTerms[trade];
}
