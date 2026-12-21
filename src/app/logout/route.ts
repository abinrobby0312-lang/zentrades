/** Sign out of the site (and drop any Google Sheets access token). */
import { NextResponse } from "next/server";
import { TOKEN_COOKIE } from "@/lib/google";
import { publicOrigin } from "@/lib/leadbot";
import { TEAM_COOKIE } from "@/lib/team-auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const res = NextResponse.redirect(`${publicOrigin(req.headers)}/login?out=1`, 303);
  res.cookies.delete({ name: TEAM_COOKIE, path: "/" });
  res.cookies.delete({ name: TOKEN_COOKIE, path: "/lead-bot" });
  return res;
}
