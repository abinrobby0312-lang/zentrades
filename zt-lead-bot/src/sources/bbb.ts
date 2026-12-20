/**
 * BBB lookup (skill 4c): search by phone digits first, then by name, inside the lead's city;
 * read the profile's details page for Principal Contacts / Business Management, Number of Employees.
 * A name is used only when phone (or name + city) matches; name-only matches get "verify".
 * Polite: one request at a time with a pause; turn it off with --no-bbb.
 */
import type { Config, FetchFn, Lead } from "../types.ts";
import { digits } from "../normalize.ts";
import { stripTags } from "./website.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function bbbLookup(l: Lead, cfg: Config, fetchFn: FetchFn, pauseMs = 1500): Promise<void> {
  const country = l.country === "Canada" ? "CAN" : "USA";
  const loc = `${l.city}, ${l.state}`;
  const tries: [string, "phone" | "name"][] = [];
  if (digits(l.phone)) tries.push([digits(l.phone), "phone"]);
  tries.push([l.name, "name"]);

  for (const [find, by] of tries) {
    await sleep(pauseMs);
    const q = new URLSearchParams({ find_country: country, find_text: find, find_loc: loc, page: "1" });
    let body: any;
    try {
      const r = await fetchFn(`https://www.bbb.org/api/search?${q}`, { headers: { Accept: "application/json" } });
      if (!r.ok) return;
      body = await r.json();
    } catch { return; }
    const results: any[] = body.results ?? [];
    const match = results.find((x) => {
      const phones = String(([] as any[]).concat(x.phone ?? [])).replace(/\D/g, "");
      const sameCity = String(x.city ?? "").toLowerCase() === l.city.toLowerCase() && String(x.state ?? "").toUpperCase() === l.state;
      if (by === "phone") return digits(l.phone) !== "" && phones.includes(digits(l.phone));
      return sameCity && stripTags(String(x.businessName ?? "")).toLowerCase().includes(l.name.toLowerCase().split(" ")[0]);
    });
    if (!match?.reportUrl) continue;
    await sleep(pauseMs);
    const url = new URL(`${match.reportUrl}/details`, "https://www.bbb.org").toString();
    let html = "";
    try {
      const r = await fetchFn(url, { headers: { Accept: "text/html" } });
      if (!r.ok) return;
      html = await r.text();
    } catch { return; }
    applyBbbDetails(l, stripTags(html), url, by === "name", cfg);
    return;
  }
}

export function applyBbbDetails(l: Lead, text: string, url: string, nameOnly: boolean, cfg: Config): void {
  const emp = text.match(/Number of Employees\s*:?\s*(\d{1,4})/i);
  if (emp && l.employees === null) { l.employees = parseInt(emp[1], 10); l.employeesSource = `BBB (${url})`; }

  const section = text.match(/(?:Principal Contacts|Business Management|Customer Contacts)([\s\S]{0,600})/i)?.[1] ?? "";
  const titles = cfg.decisionMakerTitles.map((t) => t.replace("-", "\\-")).join("|");
  const re = new RegExp(`(?:Mr\\.|Mrs\\.|Ms\\.|Dr\\.)?\\s*([A-Z][a-zA-Z'’-]+)\\s+(?:[A-Z]\\.\\s+)?([A-Z][a-zA-Z'’-]+)\\s*,\\s*(${titles})`, "g");
  let m: RegExpExecArray | null;
  const have = new Set(l.personas.map((p) => `${p.firstName} ${p.lastName}`.toLowerCase()));
  while ((m = re.exec(section))) {
    const key = `${m[1]} ${m[2]}`.toLowerCase();
    if (have.has(key)) continue;
    have.add(key);
    l.personas.push({
      firstName: m[1], lastName: m[2], title: m[3], email: "", phone: "", ownContact: false,
      rank: cfg.rankOneTitles.includes(m[3]) ? 1 : 2, source: nameOnly ? "BBB (name match only, verify)" : "BBB",
      sourceUrl: url, linkedIn: "",
    });
  }
  if (nameOnly) l.notes.push("BBB name match only, verify");
}
