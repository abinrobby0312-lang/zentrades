/**
 * Google Maps read through Chromium (skill step 1 + intent). No paid Google API is used anywhere.
 * This file holds the pure parsers (tested offline) and the in-page extraction scripts.
 * Driving the page (scrolling, clicking the Reviews tab, sorting Newest) lives in ../chromium.ts.
 * It never solves or bypasses a human check: a "/sorry/" or captcha page stops Maps for the run.
 */
import type { Config, Lead, RawReview, Review } from "../types.ts";
import { findPersonas } from "./website.ts";
import { blankLead } from "../types.ts";
import { normDomain } from "../normalize.ts";

/** One result card from the Maps search list. */
export interface MapsCard { name: string; url: string; website: string; reviewCount: number | null; category: string; phone: string }

/** A place page, read without reviews. */
export interface MapsPlace {
  name: string; url: string; category: string; address: string; phone: string; website: string;
  reviewCount: number | null; hoursLabel: string; closed: string;
}

const CA_PROV = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"];

/** "100 Main St, Austin, TX 78701, United States" -> parts. Handles a missing street and Canadian postcodes. */
export function parseAddress(addr: string): { street: string; city: string; state: string; postal: string; country: Lead["country"] } {
  const parts = addr.split(",").map((s) => s.trim()).filter(Boolean);
  let country: Lead["country"] = "";
  const last = (parts[parts.length - 1] ?? "").toLowerCase();
  if (/^(united states|usa|us)$/.test(last)) { country = "United States"; parts.pop(); }
  else if (last === "canada") { country = "Canada"; parts.pop(); }
  const tail = parts[parts.length - 1] ?? "";
  const us = tail.match(/^([A-Z]{2})\s+(\d{5})(?:-\d{4})?$/);
  const ca = tail.match(/^([A-Z]{2})\s+([A-Z]\d[A-Z]\s?\d[A-Z]\d)$/i);
  const bare = tail.match(/^([A-Z]{2})$/);
  let state = "", postal = "";
  if (ca && CA_PROV.includes(ca[1])) { state = ca[1]; postal = ca[2].toUpperCase(); country ||= "Canada"; }
  else if (us) { state = us[1]; postal = us[2]; country ||= "United States"; }
  else if (bare) { state = bare[1]; country ||= CA_PROV.includes(state) ? "Canada" : "United States"; }
  else return { street: "", city: "", state: "", postal: "", country };
  parts.pop();
  const city = parts.pop() ?? "";
  return { street: parts[0] ?? "", city, state, postal, country };
}

/** "Edited 3 weeks ago" -> ISO date. Months count as 30 days, years 365 (Google rounds these). */
export function relativeDate(text: string, today: Date): string | null {
  const t = text.toLowerCase().replace(/^edited\s+/, "").replace(/\s+on\s+google$/, "").trim();
  const iso = (d: number) => new Date(today.getTime() - d * 86_400_000).toISOString().slice(0, 10);
  if (/just now|moments? ago|minutes? ago|hours? ago/.test(t)) return iso(0);
  const m = t.match(/^(a|an|one|\d+)\s+(day|week|month|year)s?\s+ago/);
  if (!m) return null;
  const n = /^\d/.test(m[1]) ? parseInt(m[1], 10) : 1;
  const unit = { day: 1, week: 7, month: 30, year: 365 }[m[2] as "day" | "week" | "month" | "year"];
  return iso(n * unit);
}

/** Maps category label -> the Places-style type that qualify.ts already understands. */
export function categoryToType(category: string): string {
  const c = category.toLowerCase().trim();
  if (/^(hvac|air conditioning|heating|furnace|heat pump)/.test(c)) return "hvac_contractor";
  if (/^electric/.test(c)) return "electrician";
  if (/^plumb/.test(c)) return "plumber";
  return c.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

/** "Monday, Open 24 hours; Tuesday, Open 24 hours; ..." (aria-label of the hours block). */
export function open24FromLabel(label: string): Lead["open24"] {
  if (!label) return "Not Captured";
  const days = label.split(/[;.]/).map((s) => s.trim()).filter((s) => /^(mon|tue|wed|thu|fri|sat|sun)/i.test(s));
  if (days.length >= 7) return days.every((d) => /open 24 hours/i.test(d)) ? "Yes" : "No";
  if (/open 24 hours/i.test(label) && !/\d{1,2}(:\d\d)?\s?(am|pm)/i.test(label)) return "Yes";
  return /\d{1,2}(:\d\d)?\s?(am|pm)|closed/i.test(label) ? "No" : "Not Captured";
}

/** Place id as Google writes it in the URL (!1s0x..:0x..), or "" when the link has none. */
export function placeIdFromUrl(url: string): string {
  return url.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i)?.[1] ?? "";
}

export function leadFromMaps(p: MapsPlace, metro: string): Lead {
  const l = blankLead();
  const a = parseAddress(p.address);
  l.name = p.name;
  l.website = p.website;
  l.domain = normDomain(p.website);
  l.phone = p.phone;
  l.street = a.street; l.city = a.city; l.state = a.state; l.postal = a.postal; l.country = a.country;
  l.mapsUrl = p.url.split("?")[0];
  l.placeId = placeIdFromUrl(p.url);
  l.types = p.category ? [categoryToType(p.category)] : [];
  l.reviewCount = p.reviewCount;
  l.open24 = open24FromLabel(p.hoursLabel);
  l.source = "Google";
  l.metro = metro;
  if (p.closed) l.notes.push(`Maps status ${p.closed}`);
  return l;
}

export function reviewsFromRaw(raw: RawReview[], today: Date): Review[] {
  return raw.map((r) => ({ date: relativeDate(r.date, today) ?? "", text: r.text, reply: r.reply ?? "" })).filter((r) => r.date);
}

/** Card-only lead: lets obvious rejects (no website, franchise, excluded trade) skip the place-page visit. */
export function leadFromCard(c: MapsCard, city: string, state: string): Lead {
  const l = blankLead();
  l.name = c.name; l.website = c.website; l.domain = normDomain(c.website); l.phone = c.phone;
  l.city = city; l.state = state; l.country = CA_PROV.includes(state) ? "Canada" : "United States";
  l.mapsUrl = c.url.split("?")[0]; l.placeId = placeIdFromUrl(c.url);
  l.types = c.category ? [categoryToType(c.category)] : [];
  l.reviewCount = c.reviewCount; l.metro = `${city}, ${state}`;
  return l;
}

/** Owner replies signed with a name and a decision-maker title ("- Mike Reyes, Owner"). Skill 4c source 4. */
export function ownerReplyPersonas(l: Lead, cfg: Config): number {
  const have = new Set(l.personas.map((p) => `${p.firstName} ${p.lastName}`.toLowerCase()));
  let added = 0;
  for (const r of l.reviews) {
    if (!r.reply) continue;
    for (const p of findPersonas(r.reply, l.mapsUrl, cfg)) {
      const k = `${p.firstName} ${p.lastName}`.toLowerCase();
      if (have.has(k)) continue;
      have.add(k); added++;
      l.personas.push({ ...p, source: "Google owner reply", email: "", phone: "", ownContact: false });
    }
  }
  return added;
}

const REVIEW_TOOLS: [RegExp, string][] = [
  [/house\s?call\s?pro|housecall/i, "House call pro"], [/\bjobber\b/i, "Jobber"], [/service\s?titan/i, "Service Titan"],
  [/\bworkiz\b/i, "Workiz"], [/field\s?edge/i, "Field Edge"], [/kickserv/i, "Kickserv"], [/service\s?fusion/i, "Service Fusion"],
];
const BILLING = /(invoice|receipt|payment link|paid (?:by|via|through|online)|texted me|emailed me|paper (?:invoice|bill)|quickbooks)/i;

function fragment(text: string, at: number, len: number): string {
  const s = Math.max(0, at - 50), e = Math.min(text.length, at + len + 50);
  return `${s > 0 ? "…" : ""}${text.slice(s, e).replace(/\s+/g, " ").trim()}${e < text.length ? "…" : ""}`;
}

/** Skill 4b "review billing mentions": a named tool in a customer review confirms it; billing words become a note. */
export function reviewSignals(l: Lead): void {
  let billingNoted = false;
  for (const r of l.reviews) {
    if (!l.competitor) {
      for (const [re, tool] of REVIEW_TOOLS) {
        const m = r.text.match(re);
        if (!m) continue;
        l.competitor = tool; l.competitorProof = l.mapsUrl; l.softwareVerify = "Confirmed";
        l.notes.push(`${tool} named in a review ${r.date}: "${fragment(r.text, m.index ?? 0, m[0].length)}" (${l.mapsUrl})`);
        break;
      }
    }
    const b = !billingNoted && r.text.match(BILLING);
    if (b) {
      billingNoted = true;
      l.notes.push(`Billing in review ${r.date}: "${fragment(r.text, b.index ?? 0, b[0].length)}"`);
    }
  }
}

// ----------------------------------------------------------------------------- in-page scripts
// These run inside Chromium (page.evaluate) so they must be self-contained. Selectors follow the
// Maps markup as of late 2026 with fallbacks; if Google changes it, these are the lines to update.

/** Read every result card in the search list. */
export const READ_CARDS = `(() => {
  const feed = document.querySelector('div[role="feed"]') || document;
  const links = [...feed.querySelectorAll('a.hfpxzc, a[href*="/maps/place/"]')];
  const seen = new Set(); const out = [];
  for (const a of links) {
    const url = a.href; if (!url || seen.has(url)) continue; seen.add(url);
    const card = a.closest('div[role="article"]') || a.parentElement || a;
    const web = card.querySelector('a[data-value="Website"], a[aria-label^="Visit"][href^="http"]');
    const rc = [...card.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).join(' ').match(/([\\d,]+)\\s+reviews?/i);
    const text = card.innerText || '';
    const lines = text.split('\\n').map(s => s.trim()).filter(Boolean);
    const catLine = lines.find(s => s.includes('·') && !/^\\d/.test(s)) || '';
    const phone = (text.match(/\\(\\d{3}\\)\\s?\\d{3}-\\d{4}|\\+1 \\d{3}-\\d{3}-\\d{4}/) || [''])[0];
    out.push({ name: a.getAttribute('aria-label') || lines[0] || '', url, website: web ? web.href : '',
      reviewCount: rc ? parseInt(rc[1].replace(/,/g, ''), 10) : null, category: catLine.split('·')[0].trim(), phone });
  }
  return out;
})()`;

/** Read the open place page. */
export const READ_PLACE = `(() => {
  const q = (s) => document.querySelector(s);
  const label = (el) => (el && (el.getAttribute('aria-label') || el.textContent) || '').trim();
  const strip = (s) => s.replace(/^(Address|Phone|Website):\\s*/i, '').trim();
  const phoneEl = q('button[data-item-id^="phone:tel:"]');
  const rcLabel = [...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).find(s => /^[\\d,]+\\s+reviews?$/i.test(s.trim()))
    || ((document.body.innerText.match(/\\(([\\d,]+)\\)/) || [])[1] ? (document.body.innerText.match(/\\(([\\d,]+)\\)/)[1] + ' reviews') : '');
  const hours = [...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).find(s => /monday/i.test(s) && /tuesday/i.test(s))
    || label(q('[data-item-id="oh"]'));
  const body = document.body.innerText;
  return {
    name: (q('h1') ? q('h1').textContent : '').trim(),
    url: location.href,
    category: label(q('button[jsaction*="category"]')),
    address: strip(label(q('button[data-item-id="address"]'))),
    phone: phoneEl ? strip(label(phoneEl)) : '',
    website: q('a[data-item-id="authority"]') ? q('a[data-item-id="authority"]').href : '',
    reviewCount: rcLabel ? parseInt(rcLabel.replace(/,/g, ''), 10) : null,
    hoursLabel: hours || '',
    closed: /permanently closed/i.test(body) ? 'CLOSED_PERMANENTLY' : /temporarily closed/i.test(body) ? 'CLOSED_TEMPORARILY' : '',
  };
})()`;

/** Read the loaded reviews (newest first after sorting). Owner replies are part of a review, not counted. */
export const READ_REVIEWS = `(() => {
  const nodes = [...document.querySelectorAll('div.jftiEf[data-review-id], div[data-review-id][aria-label]')];
  const seen = new Set(); const out = [];
  for (const n of nodes) {
    const id = n.getAttribute('data-review-id'); if (seen.has(id)) continue; seen.add(id);
    const dateEl = n.querySelector('.rsqaWe') || [...n.querySelectorAll('span')].find(s => /ago$/i.test(s.textContent.trim()));
    const replyBox = n.querySelector('.CDe7pd');
    const textEl = [...n.querySelectorAll('.wiI7pd')].find(e => !replyBox || !replyBox.contains(e));
    const replyEl = replyBox ? replyBox.querySelector('.wiI7pd') || replyBox : null;
    out.push({ date: dateEl ? dateEl.textContent.trim() : '', text: textEl ? textEl.textContent.trim() : '',
      reply: replyEl ? replyEl.textContent.replace(/^\\s*Response from the owner[^\\n]*\\n?/i, '').trim() : '' });
  }
  return out;
})()`;

/** Expand truncated review and reply texts ("More"). */
export const EXPAND_MORE = `(() => {
  const btns = [...document.querySelectorAll('div[data-review-id] button')].filter(b => /^(more|see more)$/i.test((b.getAttribute('aria-label') || b.textContent || '').trim()));
  btns.forEach(b => b.click());
  return btns.length;
})()`;

/** Scroll the nearest scrollable ancestor of the first match (results list or reviews pane). */
export const SCROLL_PANE = (selector: string) => `(() => {
  let el = document.querySelector(${JSON.stringify(selector)});
  while (el && el !== document.body && !(el.scrollHeight > el.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
  const target = el && el !== document.body ? el : document.scrollingElement;
  target.scrollTop = target.scrollHeight;
  return /reached the end of the list/i.test(document.body.innerText);
})()`;

export const BLOCKED = (url: string, html: string) =>
  /\/sorry\//.test(url) || /unusual traffic|recaptcha|captcha-form/i.test(html.slice(0, 20_000));
