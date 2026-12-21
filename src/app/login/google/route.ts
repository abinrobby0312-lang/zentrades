/** Site sign-in with Google: asks only for the email, then the callback checks it against the allow-list. */
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { LOGIN_SCOPE, STATE_COOKIE, authUrl, googleConfig, seal } from "@/lib/google";
import { publicOrigin } from "@/lib/leadbot";
import { googleLoginReady } from "@/lib/team-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const origin = publicOrigin(req.headers);
  const nextParam = new URL(req.url).searchParams.get("next") ?? "/lead-bot";
  const next = /^\/(lead-bot|reports)/.test(nextParam) ? nextParam : "/lead-bot";
  const cfg = googleConfig();
  if (!cfg || !googleLoginReady()) return NextResponse.redirect(`${origin}/login?next=${encodeURIComponent(next)}`);
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(authUrl(cfg.clientId, origin, state, LOGIN_SCOPE));
  res.cookies.set(STATE_COOKIE, seal({ state, next, purpose: "login" }), {
    httpOnly: true, secure: origin.startsWith("https"), sameSite: "lax", maxAge: 600, path: "/",
  });
  return res;
}
