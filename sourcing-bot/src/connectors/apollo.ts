/**
 * Apollo enrichment (OB System.MD Phase 2: "trigger enrichment through Apollo").
 * Step 1 search people at the domain by persona title (search does not reveal emails).
 * Step 2 reveal email with people/match — this is the call that spends a credit.
 * Endpoints follow Apollo's public REST API; check them against
 * https://docs.apollo.io before the first live run.
 */
import type { Account, Config, Contact } from "../types.ts";

export type FetchFn = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) =>
  Promise<{ ok: boolean; status: number; json(): Promise<any> }>;

const BASE = "https://api.apollo.io/api/v1";

export interface ApolloResult { contactsAdded: number; creditsSpent: number; error?: string }

export async function enrichWithApollo(
  a: Account, credits: number, cfg: Config, apiKey: string, fetchFn: FetchFn,
): Promise<ApolloResult> {
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-cache", "x-api-key": apiKey };
  if (!a.domain) {
    // Helium 10 exports carry no website: resolve the brand's domain by company name first.
    const org = await fetchFn(`${BASE}/mixed_companies/search`, {
      method: "POST", headers,
      body: JSON.stringify({ q_organization_name: a.brand, per_page: 1 }),
    });
    const found = org.ok ? ((await org.json()).organizations ?? [])[0] : undefined;
    const domain = found?.primary_domain ?? "";
    if (!domain) return { contactsAdded: 0, creditsSpent: 0, error: "website not found — add it by hand, then re-run" };
    a.domain = domain;
    a.website = found.website_url ?? `https://${domain}`;
    if (!a.companyLinkedIn && found.linkedin_url) a.companyLinkedIn = found.linkedin_url;
    a.notes.push(`Website matched by name in Apollo (${domain}) — confirm it's the right brand`);
  }

  const search = await fetchFn(`${BASE}/mixed_people/api_search`, {
    method: "POST", headers,
    body: JSON.stringify({
      q_organization_domains_list: [a.domain],
      person_titles: cfg.enrichment.personaTitles,
      per_page: 10,
    }),
  });
  if (!search.ok) return { contactsAdded: 0, creditsSpent: 0, error: `people search HTTP ${search.status}` };
  const people: any[] = (await search.json()).people ?? [];
  const known = new Set(a.contacts.map((c) => `${c.firstName} ${c.lastName}`.toLowerCase()));
  const candidates = people.filter((p) => !known.has(`${p.first_name} ${p.last_name ?? ""}`.toLowerCase().trim()));

  let spent = 0;
  let added = 0;
  for (const p of candidates) {
    if (spent >= credits) break;
    const match = await fetchFn(`${BASE}/people/match`, {
      method: "POST", headers,
      body: JSON.stringify({ id: p.id, reveal_personal_emails: false }),
    });
    spent++;
    if (!match.ok) continue;
    const person = (await match.json()).person ?? {};
    if (!person.email) continue;
    const c: Contact = {
      firstName: person.first_name ?? p.first_name ?? "",
      lastName: person.last_name ?? p.last_name ?? "",
      title: person.title ?? p.title ?? "",
      email: person.email,
      phone: person.organization?.phone ?? "",
      linkedIn: person.linkedin_url ?? "",
    };
    a.contacts.push(c);
    added++;
  }
  return { contactsAdded: added, creditsSpent: spent };
}
