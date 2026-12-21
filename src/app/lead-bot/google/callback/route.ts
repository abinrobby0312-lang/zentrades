/** Google sends the SDR back here after sign-in. Checks the state, gets a short-lived token, keeps it in a cookie. */
import { NextResponse, type NextRequest } from "next/server";
import { STATE_COOKIE, TOKEN_COOKIE, exchangeCode, seal, unseal } from "@/lib/google";
import { publicOrigin } from "@/lib/leadbot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const origin = publicOrigin(req.headers);
  const sp = req.nextUrl.searchParams;
  const saved = unseal<{ state: string; next: string }>(req.cookies.get(STATE_COOKIE)?.value);
  const next = saved?.next ?? "/lead-bot/sync";
  const back = (msg?: string) => {
    const url = new URL(`${origin}${next}`);
    if (msg) url.searchParams.set("gerror", msg);
    const res = NextResponse.redirect(url);
    res.cookies.delete({ name: STATE_COOKIE, path: "/lead-bot/google" });
    return res;
  };
  if (!saved || sp.get("state") !== saved.state) return back("Sign-in didn't match this browser. Try again.");
  if (sp.get("error")) return back(sp.get("error") === "access_denied" ? "Google access wasn't allowed." : `Google said: ${sp.get("error")}`);
  const code = sp.get("code");
  if (!code) return back("Google didn't return a sign-in code. Try again.");
  try {
    const session = await exchangeCode(code, origin);
    const res = back();
    res.cookies.set(TOKEN_COOKIE, seal(session), {
      httpOnly: true, secure: origin.startsWith("https"), sameSite: "lax",
      maxAge: Math.max(60, Math.floor((session.expiresAt - Date.now()) / 1000)), path: "/lead-bot",
    });
    return res;
  } catch (e) {
    return back((e as Error).message);
  }
}
