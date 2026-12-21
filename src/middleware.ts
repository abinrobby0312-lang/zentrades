/** Lead-bot pages, files and reports hold real lead data: teammates sign in (Google, or the team code until then). */
import { NextResponse, type NextRequest } from "next/server";
import { TEAM_COOKIE, whoIs } from "@/lib/team-auth";

export async function middleware(req: NextRequest) {
  // Google sends people back here during sign-in, before they have a session; the route checks its own state.
  if (req.nextUrl.pathname === "/lead-bot/google/callback") return NextResponse.next();
  if (await whoIs(req.cookies.get(TEAM_COOKIE)?.value)) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/lead-bot", "/lead-bot/:path*", "/reports", "/reports/:path*"] };
