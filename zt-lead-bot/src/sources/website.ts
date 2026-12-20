/**
 * Website scan (skill 4b + 4c website part): fetch the homepage plus up to 5 same-site pages whose
 * link text/URL mentions pay, invoice, portal, book, schedule, careers, jobs, about, team ...
 * Collect every link / iframe / script src and match FSM + payment signatures.
 * Never infer a tool from a generic "Book Online" button: only a signature URL counts.
 * In Chromium mode the page is rendered and every URL it loads (scripts, iframes, XHR) is checked too,
 * which catches booking widgets injected by JavaScript. Without Chromium it is a plain HTTP fetch.
 * It never solves or bypasses a human check.
 */
import type { Config, FetchFn, Lead, PageGetter, PageResult, Persona } from "../types.ts";
import { normDomain } from "../normalize.ts";

const UA = "Mozilla/5.0 (compatible; ZTLeadBot/1.0; +local research)";

const GUESS_PATHS = ["/about", "/about-us", "/our-team", "/team", "/meet-the-team", "/contact", "/contact-us"];

/** Plain HTTP getter (no browser). */
export function staticGetter(fetchFn: FetchFn): PageGetter {
  return Object.assign((url: string) => get(url, fetchFn), { label: "static page fetch" as const });
}

async function get(url: string, fetchFn: FetchFn): Promise<PageResult | null> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 15_000);
    const r = await fetchFn(url, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const html = await r.text();
    if (/cf-challenge|captcha|attention required/i.test(html.slice(0, 5000))) return null;
    return { html, finalUrl: r.url || url, requests: [] };
  } catch {
    return null;
  }
}

export function extractRefs(html: string, base: string): { href: string; text: string }[] {
  const out: { href: string; text: string }[] = [];
  const re = /<(a|iframe|script|link|form)\b[^>]*?(?:href|src|action)\s*=\s*["']([^"']+)["'][^>]*>([\s\S]{0,200}?)(?:<\/a>|)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    try {
      out.push({ href: new URL(m[2], base).toString(), text: stripTags(m[3] ?? "").slice(0, 80) });
    } catch { /* bad URL */ }
  }
  return out;
}

export function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'")
    .replace(/\s+/g, " ").trim();
}

export function matchSignatures(refs: string[], sigs: Record<string, string[]>): { tool: string; proof: string } | null {
  for (const [tool, keys] of Object.entries(sigs)) {
    const hit = refs.find((r) => keys.some((k) => r.toLowerCase().includes(k)));
    if (hit) return { tool, proof: hit };
  }
  return null;
}

const NAME = "([A-Z][a-z]+(?:\\s[A-Z]\\.)?\\s(?:Mc|Mac|O')?[A-Z][a-zA-Z'’-]+)";

/** Named decision-makers on a page: "Jane Doe, Owner", "Owner: Jane Doe", "Jane Doe – President". */
export function findPersonas(text: string, pageUrl: string, cfg: Config): Omit<Persona, "email" | "phone" | "ownContact">[] {
  const found = new Map<string, Omit<Persona, "email" | "phone" | "ownContact">>();
  const titles = [...cfg.decisionMakerTitles].sort((a, b) => b.length - a.length).map((t) => t.replace(/[-]/g, "\\-"));
  const T = `(${titles.join("|")})`;
  const patterns = [
    new RegExp(`${NAME}\\s*(?:,|–|—|-|\\||\\bis\\s+(?:the|our)\\s+)\\s*(?:and\\s+)?${T}\\b`, "g"),
    new RegExp(`\\b${T}\\s*(?::|–|—|-|,)\\s*${NAME}`, "g"),
    new RegExp(`\\b${T}\\s+${NAME}\\b`, "g"),
  ];
  const bad = /^(Service|Customer|Our|The|Your|Call|Contact|Licensed|Master|Free|Book|Read|Learn|View|Get|Home|About)\b/;
  patterns.forEach((re, i) => {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const [name, title] = i === 0 ? [m[1], m[2]] : [m[2], m[1]];
      if (bad.test(name)) continue;
      const [first, ...rest] = name.split(" ");
      const key = name.toLowerCase();
      if (found.has(key)) continue;
      found.set(key, {
        firstName: first, lastName: rest.join(" "), title,
        rank: cfg.rankOneTitles.includes(title) ? 1 : 2, source: "website", sourceUrl: pageUrl, linkedIn: "",
      });
    }
  });
  return [...found.values()];
}

/** JSON-LD founder/employee entries with a job title. */
export function jsonLdPersonas(html: string, pageUrl: string, cfg: Config): Omit<Persona, "email" | "phone" | "ownContact">[] {
  const out: Omit<Persona, "email" | "phone" | "ownContact">[] = [];
  const blocks = html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) ?? [];
  for (const b of blocks) {
    try {
      const data = JSON.parse(b.replace(/<[^>]+>/g, ""));
      const nodes = ([] as any[]).concat(data, data["@graph"] ?? []);
      for (const n of nodes) {
        for (const p of ([] as any[]).concat(n?.founder ?? [], n?.employee ?? [])) {
          const title = cfg.decisionMakerTitles.find((t) => (p?.jobTitle ?? (n.founder ? "Founder" : "")).toLowerCase().includes(t.toLowerCase()));
          if (!p?.name || !title) continue;
          const [first, ...rest] = String(p.name).split(" ");
          out.push({ firstName: first, lastName: rest.join(" "), title, rank: cfg.rankOneTitles.includes(title) ? 1 : 2, source: "website", sourceUrl: pageUrl, linkedIn: "" });
        }
      }
    } catch { /* invalid JSON-LD */ }
  }
  return out;
}

export function statedTeamSize(text: string): { n: number; quote: string } | null {
  const pats = [
    /team of\s+(\d{1,3})\b/i,
    /\b(\d{1,3})\+?\s+(?:full[- ]time\s+)?(?:employees|staff members|technicians|techs|electricians|plumbers|team members)\b/i,
    /staff of\s+(\d{1,3})\b/i,
  ];
  for (const p of pats) {
    const m = text.match(p);
    if (m) return { n: parseInt(m[1], 10), quote: m[0] };
  }
  return null;
}

export function emailsIn(html: string, domain: string): string[] {
  const all = new Set<string>();
  for (const m of html.matchAll(/mailto:([^"'?\s>]+)/gi)) all.add(decodeURIComponent(m[1]).toLowerCase());
  for (const m of stripTags(html).matchAll(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g)) all.add(m[0].toLowerCase());
  const list = [...all].filter((e) => !/\.(png|jpg|gif|webp|svg)$/.test(e) && !/example\.|sentry|wixpress|godaddy/.test(e));
  return list.sort((a, b) => Number(normDomain(b) === domain) - Number(normDomain(a) === domain));
}

export async function scanWebsite(l: Lead, cfg: Config, fetchFn: FetchFn, getter: PageGetter = staticGetter(fetchFn)): Promise<void> {
  if (!l.website) return;
  const tries = [l.website, l.website.replace("://", "://www."), l.website.replace(/^https:/, "http:")];
  let home: PageResult | null = null;
  for (const u of tries) { home = await getter(u); if (home) break; }
  if (!home) {
    l.siteFetched = "failed";
    l.softwareVerify = "Check Site";
    l.notes.push("Site blocked or unreachable — open it and click Request Service / Book / Pay to check the tool");
    return;
  }
  l.siteFetched = getter.label;
  l.scanned = true;
  const pages = [{ url: home.finalUrl, html: home.html }];
  const loaded = [...home.requests];
  const refs = extractRefs(home.html, home.finalUrl);
  const host = normDomain(home.finalUrl);
  const follow = refs
    .filter((r) => normDomain(r.href) === host && !/\.(pdf|jpg|png|css|js)(\?|$)/i.test(r.href))
    .filter((r) => cfg.scanLinkWords.some((w) => `${r.href} ${r.text}`.toLowerCase().includes(w)))
    .map((r) => r.href.split("#")[0]);
  for (const u of [...new Set(follow)].slice(0, cfg.maxScanPages)) {
    const p = await getter(u);
    if (p) { pages.push({ url: u, html: p.html }); refs.push(...extractRefs(p.html, u)); loaded.push(...p.requests); }
  }

  // No decision-maker on the linked pages? Try the usual team/about/contact paths (often linked only from a JS menu).
  const hasPerson = () => pages.some((p) => jsonLdPersonas(p.html, p.url, cfg).length || findPersonas(stripTags(p.html), p.url, cfg).length);
  if (!hasPerson()) {
    const done = new Set(pages.map((p) => new URL(p.url).pathname.replace(/\/$/, "")));
    for (const path of GUESS_PATHS.filter((x) => !done.has(x)).slice(0, cfg.maxGuessPages ?? 4)) {
      const u = new URL(path, home.finalUrl).toString();
      const p = await getter(u);
      if (!p || normDomain(p.finalUrl) !== host) continue;
      pages.push({ url: u, html: p.html }); refs.push(...extractRefs(p.html, u)); loaded.push(...p.requests);
      if (hasPerson()) break;
    }
  }

  const allRefs = refs.map((r) => r.href).concat(loaded);
  const allHtml = pages.map((p) => p.html).join("\n");
  const fsm = matchSignatures(allRefs.concat(allHtml.match(/https?:\/\/[^\s"'<>]+/g) ?? []), cfg.softwareSignatures);
  if (fsm) { l.competitor = fsm.tool; l.competitorProof = fsm.proof.replace(/\?.*$/, ""); l.softwareVerify = "Confirmed"; }
  const acct = matchSignatures(allRefs, cfg.accountingSignatures);
  if (acct) {
    l.accounting = acct.tool === "Other" ? "" : acct.tool;
    l.notes.push(`Payments via ${normDomain(acct.proof)} (${acct.proof.replace(/\?.*$/, "")})`);
  }
  if (!fsm) l.softwareVerify = "Ask on Call";

  l.siteText = pages.map((p) => stripTags(p.html)).join(" ").slice(0, 200_000);
  if (/<html[^>]+lang=["']fr/i.test(home.html) && !/<html[^>]+lang=["']en/i.test(home.html)) l.notes.push("FRENCH_ONLY");

  const emails = emailsIn(allHtml, l.domain);
  if (emails[0]) l.email = emails[0];

  const size = statedTeamSize(l.siteText);
  if (size) { l.employees = size.n; l.employeesSource = `website: "${size.quote}"`; }

  const seen = new Set(l.personas.map((p) => `${p.firstName} ${p.lastName}`.toLowerCase()));
  for (const page of pages) {
    for (const p of [...jsonLdPersonas(page.html, page.url, cfg), ...findPersonas(stripTags(page.html), page.url, cfg)]) {
      const k = `${p.firstName} ${p.lastName}`.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      const own = emails.find((e) => e.startsWith(`${p.firstName.toLowerCase()}@`) || e.startsWith(`${p.firstName.toLowerCase()}.`));
      l.personas.push({ ...p, email: own ?? "", phone: "", ownContact: Boolean(own) });
    }
  }
}
