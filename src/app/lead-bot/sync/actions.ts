"use server";
/** Sync to Google Sheet: writes the team lead sheet rows to the SDR's sheet with their Google sign-in. */
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { parseExport, runsFor, sheetRows, SHEET_COLUMNS } from "@/lib/export";
import { GoogleAuthError, SHEET_COOKIE, TOKEN_COOKIE, liveSession, spreadsheetIdFrom, syncToSheet, unseal, type GoogleSession } from "@/lib/google";

export interface SyncState { ok?: boolean; error?: string; needsSignIn?: boolean; url?: string; added?: number; already?: number; created?: boolean }

export async function syncAction(_prev: SyncState, form: FormData): Promise<SyncState> {
  const jar = await cookies();
  const session = liveSession(unseal<GoogleSession>(jar.get(TOKEN_COOKIE)?.value));
  if (!session) return { needsSignIn: true };
  const q = parseExport(new URLSearchParams(String(form.get("query") ?? "")));
  if (!q) return { error: "Bad sync request." };
  const target = String(form.get("target") ?? "new");
  let spreadsheetId: string | null = null;
  if (target === "saved") spreadsheetId = jar.get(SHEET_COOKIE)?.value ?? null;
  if (target === "link") {
    spreadsheetId = spreadsheetIdFrom(String(form.get("link") ?? ""));
    if (!spreadsheetId) return { error: "Paste the link of a Google Sheet (it looks like docs.google.com/spreadsheets/d/…)." };
  }
  const runs = await runsFor({ ...q, type: "sheet" });
  if (!runs) return { error: "That run wasn't found." };
  runs.sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));
  const rows = sheetRows(runs);
  try {
    const r = await syncToSheet({ token: session.token, spreadsheetId, title: "ZenTrades leads", header: [...SHEET_COLUMNS], rows });
    const https = ((await headers()).get("x-forwarded-proto") ?? "").startsWith("https");
    jar.set(SHEET_COOKIE, r.spreadsheetId, { httpOnly: true, secure: https, sameSite: "lax", maxAge: 60 * 60 * 24 * 365, path: "/lead-bot" });
    return { ok: true, url: r.url, added: r.added, already: r.already, created: r.created };
  } catch (e) {
    if (e instanceof GoogleAuthError) { jar.delete({ name: TOKEN_COOKIE, path: "/lead-bot" }); return { needsSignIn: true }; }
    return { error: (e as Error).message };
  }
}

export async function signOutGoogle(form: FormData) {
  (await cookies()).delete({ name: TOKEN_COOKIE, path: "/lead-bot" });
  const back = String(form.get("back") ?? "/lead-bot/sync");
  redirect(back.startsWith("/lead-bot") ? back : "/lead-bot/sync");
}
