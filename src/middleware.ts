/** Lead-bot pages, files and reports hold real lead data: teammates sign in with the team access code. */
import { NextResponse, type NextRequest } from "next/server";

async function expected(code: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`zt-team:${code}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function middleware(req: NextRequest) {
  const code = process.env.TEAM_ACCESS_CODE;
  const cookie = req.cookies.get("zt_team")?.value;
  if (code && cookie && cookie === (await expected(code))) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(req.nextUrl.pathname)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/lead-bot", "/lead-bot/:path*", "/reports", "/reports/:path*"] };
