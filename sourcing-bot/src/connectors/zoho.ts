/**
 * Zoho CRM push (OB System.MD Phase 2: "push it to the CRM in the 'Lead ingestion' module";
 * Sequential Workflow: "check Zoho for an existing domain match — match → update, no match → create").
 * Uses the Zoho CRM v6 REST API with an OAuth refresh token.
 * FIELD_MAP holds the module's field API names — confirm them in
 * Zoho Setup → Developer Hub → APIs → API Names before the first live push.
 */
import type { Account } from "../types.ts";
import type { FetchFn } from "./apollo.ts";

export const FIELD_MAP: Record<string, (a: Account) => string | number> = {
  Brand_Name: (a) => a.brand,
  Website: (a) => a.website || (a.domain ? `https://${a.domain}` : ""),
  Country: (a) => a.country,
  Source_Tag: (a) => a.tag,
  Annual_Revenue: (a) => a.revenueLabel,
  No_of_Employees: (a) => a.employees ?? "",
  Reference_ASIN: (a) => a.referenceAsin,
  Amazon_Presence: (a) => a.amazonPresence,
  A_Content: (a) => a.aPlusContent,
  Product_Video: (a) => a.productVideo,
  Brand_Store: (a) => a.brandStore,
  Sponsored_Ads: (a) => a.sponsoredAds,
  Category: (a) => a.category,
  Sub_category: (a) => a.subCategory,
  Notes: (a) => a.notes.join(" | "),
  Lead_Score: (a) => a.score,
  Tier: (a) => a.tier,
  First_Name: (a) => a.contacts[0]?.firstName ?? "",
  Last_Name: (a) => a.contacts[0]?.lastName || a.brand,
  Email: (a) => a.contacts[0]?.email ?? "",
  Title: (a) => a.contacts[0]?.title ?? "",
  Contact_LinkedIn: (a) => a.contacts[0]?.linkedIn ?? "",
};

export interface ZohoCreds { clientId: string; clientSecret: string; refreshToken: string; accountsDomain: string }

export async function zohoToken(c: ZohoCreds, fetchFn: FetchFn): Promise<string> {
  const q = new URLSearchParams({
    refresh_token: c.refreshToken, client_id: c.clientId, client_secret: c.clientSecret, grant_type: "refresh_token",
  });
  const r = await fetchFn(`${c.accountsDomain}/oauth/v2/token?${q}`, { method: "POST", headers: {} });
  const body = await r.json();
  if (!r.ok || !body.access_token) throw new Error(`Zoho token refresh failed (HTTP ${r.status})`);
  return body.access_token;
}

export function toRecord(a: Account): Record<string, string | number> {
  const rec: Record<string, string | number> = {};
  for (const [field, get] of Object.entries(FIELD_MAP)) {
    const v = get(a);
    if (v !== "" && v !== null && v !== undefined) rec[field] = v;
  }
  return rec;
}

export interface PushResult { created: number; updated: number; failed: { brand: string; error: string }[] }

export async function pushToZoho(
  accounts: Account[], module: string, apiDomain: string, token: string, fetchFn: FetchFn, today: string,
): Promise<PushResult> {
  const headers = { Authorization: `Zoho-oauthtoken ${token}`, "Content-Type": "application/json" };
  const res: PushResult = { created: 0, updated: 0, failed: [] };
  for (const a of accounts) {
    try {
      let existingId = "";
      if (a.domain) {
        const criteria = encodeURIComponent(`(Website:equals:${a.domain})`);
        const s = await fetchFn(`${apiDomain}/crm/v6/${module}/search?criteria=${criteria}`, { method: "GET", headers });
        if (s.status === 200) existingId = (await s.json()).data?.[0]?.id ?? "";
      }
      const rec = toRecord(a);
      const r = existingId
        ? await fetchFn(`${apiDomain}/crm/v6/${module}/${existingId}`, { method: "PUT", headers, body: JSON.stringify({ data: [rec] }) })
        : await fetchFn(`${apiDomain}/crm/v6/${module}`, { method: "POST", headers, body: JSON.stringify({ data: [rec] }) });
      const body = await r.json();
      const status = body.data?.[0]?.status;
      if (!r.ok || status !== "success") throw new Error(body.data?.[0]?.message ?? `HTTP ${r.status}`);
      if (existingId) res.updated++; else res.created++;
      a.pushedToCrm = true;
      a.crmPushDate = today;
    } catch (e) {
      res.failed.push({ brand: a.brand, error: (e as Error).message });
    }
  }
  return res;
}
