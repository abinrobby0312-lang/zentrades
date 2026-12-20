/** Before each run the bot fetches the domains teammates already sourced, so no one re-delivers them. */
import { NextResponse } from "next/server";
import { botAuthorized, blobConfigured, teamSkipDomains } from "@/lib/leadbot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!botAuthorized(req)) return NextResponse.json({ error: "Bad or missing team key (ZT_TEAM_KEY)" }, { status: 401 });
  if (!blobConfigured()) return NextResponse.json({ error: "Storage is not set up on the team app (BLOB_READ_WRITE_TOKEN)" }, { status: 503 });
  return NextResponse.json(await teamSkipDomains());
}
