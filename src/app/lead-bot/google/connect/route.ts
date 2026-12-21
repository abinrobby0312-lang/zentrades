/** Starts Google sign-in. Behind the team sign-in (middleware). */
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { STATE_COOKIE, authUrl, googleConfig, seal } from "@/lib/google";
import { publicOrigin } from "@/lib/leadbot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const origin = publicOrigin(req.headers);
  const nextParam = new URL(req.url).searchParams.get("next") ?? "/lead-bot/sync";
  const next = nextParam.startsWith("/lead-bot") ? nextParam : "/lead-bot/sync";
  const cfg = googleConfig();
  if (!cfg) return NextResponse.redirect(`${origin}${next}`);
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(authUrl(cfg.clientId, origin, state));
  res.cookies.set(STATE_COOKIE, seal({ state, next, purpose: "sync" }), {
    httpOnly: true, secure: origin.startsWith("https"), sameSite: "lax", maxAge: 600, path: "/",
  });
  return res;
}
