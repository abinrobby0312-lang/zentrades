/**
 * Google sign-in (OAuth 2.0, web server flow) and the Sheets sync.
 *
 * - Scope: Google Sheets only (read and write the sheets the SDR syncs to). No Gmail, Drive listing or profile.
 * - No refresh token is kept. The short-lived access token (about an hour) sits in an encrypted, http-only cookie in
 *   the SDR's own browser; after it expires they sign in again. Nothing Google-related is stored on the server.
 * - Rows are written RAW (never parsed as formulas) to a tab called "ZenTrades leads", and only rows the tab doesn't
 *   have yet (same company domain + decision-maker email + name) are appended.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const GOOGLE_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
export const TOKEN_COOKIE = "zt_google";
export const STATE_COOKIE = "zt_google_state";
export const SHEET_COOKIE = "zt_gsheet";
export const TAB = "ZenTrades leads";

type FetchFn = typeof fetch;

export function googleConfig(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.GOOGLE_CLIENT_ID, clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export const redirectUri = (origin: string) => `${origin}/lead-bot/google/callback`;

export function authUrl(clientId: string, origin: string, state: string): string {
  const p = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri(origin), response_type: "code", scope: GOOGLE_SCOPE,
    access_type: "online", include_granted_scopes: "true", prompt: "select_account", state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export async function exchangeCode(code: string, origin: string, fetchFn: FetchFn = fetch): Promise<{ token: string; expiresAt: number }> {
  const cfg = googleConfig();
  if (!cfg) throw new Error("Google sign-in isn't set up");
  const res = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: cfg.clientId, client_secret: cfg.clientSecret, redirect_uri: redirectUri(origin), grant_type: "authorization_code" }),
  });
  const j = await res.json() as { access_token?: string; expires_in?: number; scope?: string; error_description?: string; error?: string };
  if (!res.ok || !j.access_token) throw new Error(j.error_description || j.error || `token exchange failed (${res.status})`);
  if (j.scope && !j.scope.split(" ").includes(GOOGLE_SCOPE)) throw new Error("Google Sheets access wasn't granted. Sign in again and allow it.");
  return { token: j.access_token, expiresAt: Date.now() + Math.max(60, (j.expires_in ?? 3600) - 60) * 1000 };
}

// ------------------------------------------------------------------ cookie sealing (AES-256-GCM)

function key(): Buffer {
  const secret = process.env.TEAM_UPLOAD_KEY || process.env.GOOGLE_CLIENT_SECRET;
  if (!secret) throw new Error("no secret to seal the Google cookie with");
  return createHash("sha256").update(`zt-google-cookie:${secret}`).digest();
}

export function seal(data: object): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(data), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

export function unseal<T>(value: string | undefined): T | null {
  if (!value) return null;
  try {
    const raw = Buffer.from(value, "base64url");
    const d = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8")) as T;
  } catch { return null; }
}

export interface GoogleSession { token: string; expiresAt: number }
export const liveSession = (s: GoogleSession | null): GoogleSession | null => (s && s.expiresAt > Date.now() ? s : null);

// ------------------------------------------------------------------ Sheets

/** Accepts a full Google Sheets link or a bare spreadsheet ID. */
export function spreadsheetIdFrom(input: string): string | null {
  const s = input.trim();
  const m = s.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/) ?? s.match(/^([A-Za-z0-9_-]{20,})$/);
  return m ? m[1] : null;
}

export const sheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

export class GoogleAuthError extends Error {}

async function call<T>(fetchFn: FetchFn, token: string, method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetchFn(url, {
    method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (res.status === 401) throw new GoogleAuthError("Google sign-in expired");
  if (!res.ok) {
    let msg = text.slice(0, 200);
    try { msg = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? msg; } catch { /* keep text */ }
    if (res.status === 404) msg = "That sheet wasn't found. Check the link.";
    if (res.status === 403) msg = "Your Google account can't edit that sheet. Use a sheet you can edit, or create a new one.";
    throw new Error(msg);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

const API = "https://sheets.googleapis.com/v4/spreadsheets";
const colLetter = (n: number) => { let s = ""; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const rowKey = (r: string[]) => [r[1], r[19], r[20], r[21]].map((v) => (v ?? "").trim().toLowerCase()).join("|");

export interface SyncResult { spreadsheetId: string; url: string; added: number; already: number; created: boolean }

/**
 * Append the rows (header first if the tab is empty) to the "ZenTrades leads" tab of the given spreadsheet, or of a
 * new one when spreadsheetId is null. Rows already in the tab are skipped.
 */
export async function syncToSheet(o: {
  token: string; spreadsheetId: string | null; title: string; header: string[]; rows: string[][]; fetchFn?: FetchFn;
}): Promise<SyncResult> {
  const f = o.fetchFn ?? fetch;
  let id = o.spreadsheetId;
  let created = false;
  if (!id) {
    const made = await call<{ spreadsheetId: string }>(f, o.token, "POST", API, {
      properties: { title: o.title }, sheets: [{ properties: { title: TAB, gridProperties: { frozenRowCount: 1 } } }],
    });
    id = made.spreadsheetId;
    created = true;
  } else {
    const meta = await call<{ sheets?: { properties: { title: string } }[] }>(f, o.token, "GET", `${API}/${id}?fields=sheets.properties.title`);
    if (!meta.sheets?.some((s) => s.properties.title === TAB)) {
      await call(f, o.token, "POST", `${API}/${id}:batchUpdate`, { requests: [{ addSheet: { properties: { title: TAB, gridProperties: { frozenRowCount: 1 } } } }] });
    }
  }
  const range = `'${TAB}'!A1:${colLetter(o.header.length)}`;
  const got = await call<{ values?: string[][] }>(f, o.token, "GET", `${API}/${id}/values/${encodeURIComponent(range)}`);
  const existing = got.values ?? [];
  const have = new Set(existing.slice(1).map(rowKey));
  const fresh: string[][] = [];
  for (const r of o.rows) { const k = rowKey(r); if (!have.has(k)) { have.add(k); fresh.push(r); } }
  const values = [...(existing.length ? [] : [o.header]), ...fresh];
  if (values.length) {
    await call(f, o.token, "POST", `${API}/${id}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values });
  }
  return { spreadsheetId: id, url: sheetUrl(id), added: fresh.length, already: o.rows.length - fresh.length, created };
}
