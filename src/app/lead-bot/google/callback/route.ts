/**
 * Google sends people back here after sign-in. Two purposes, told apart by the sealed state cookie:
 *  - login: check the verified email against the allow-list, then start a site session;
 *  - sync:  (already signed in to the site) keep a short-lived Google Sheets token for the sync page.
 */
import { NextResponse, type NextRequest } from "next/server";
import { STATE_COOKIE, TOKEN_COOKIE, emailFromIdToken, exchangeCode, googleConfig, seal, unseal } from "@/lib/google";
import { publicOrigin } from "@/lib/leadbot";
import { SESSION_DAYS, TEAM_COOKIE, allowedEmail, googleCookieValue, whoIs } from "@/lib/team-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const origin = publicOrigin(req.headers);
  const secure = origin.startsWith("https");
  const sp = req.nextUrl.searchParams;
  const saved = unseal<{ state: string; next: string; purpose?: "login" | "sync" }>(req.cookies.get(STATE_COOKIE)?.value);
  const login = saved?.purpose === "login";
  const next = saved?.next ?? "/lead-bot";
  const go = (path: string, msg?: string) => {
    const url = new URL(`${origin}${path}`);
    if (msg) url.searchParams.set(login ? "error" : "gerror", msg);
    const res = NextResponse.redirect(url);
    res.cookies.delete({ name: STATE_COOKIE, path: "/" });
    return res;
  };
  const fail = (msg: string) => (login ? go(`/login?next=${encodeURIComponent(next)}`, msg) : go(next, msg));

  if (!saved || sp.get("state") !== saved.state) return go("/login", "Sign-in didn't match this browser. Try again.");
  if (sp.get("error")) return fail(sp.get("error") === "access_denied" ? "Google sign-in was cancelled." : `Google said: ${sp.get("error")}`);
  const code = sp.get("code");
  const cfg = googleConfig();
  if (!code || !cfg) return fail("Google didn't return a sign-in code. Try again.");

  if (login) {
    try {
      const t = await exchangeCode(code, origin, fetch, null);
      const email = emailFromIdToken(t.idToken, cfg.clientId);
      if (!email) return fail("Google didn't confirm an email for that account.");
      if (!allowedEmail(email)) return fail(`${email} isn't allowed here. Sign in with your work Google account.`);
      const res = go(next);
      res.cookies.set(TEAM_COOKIE, await googleCookieValue(email), { httpOnly: true, secure, sameSite: "lax", maxAge: SESSION_DAYS * 86400, path: "/" });
      return res;
    } catch (e) {
      return fail((e as Error).message);
    }
  }

  // Sync: only for someone already signed in to the site.
  if (!(await whoIs(req.cookies.get(TEAM_COOKIE)?.value))) return go(`/login?next=${encodeURIComponent(next)}`);
  try {
    const session = await exchangeCode(code, origin);
    const res = go(next);
    res.cookies.set(TOKEN_COOKIE, seal({ token: session.token, expiresAt: session.expiresAt }), {
      httpOnly: true, secure, sameSite: "lax", maxAge: Math.max(60, Math.floor((session.expiresAt - Date.now()) / 1000)), path: "/lead-bot",
    });
    return res;
  } catch (e) {
    return fail((e as Error).message);
  }
}
