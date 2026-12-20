/** The bot's files for the one-line install (Bearer: team setup code or upload key). No .env: the installer writes it. */
import { NextResponse } from "next/server";
import { botAuthorized } from "@/lib/leadbot";
import { botEntries } from "@/lib/botbundle";
import { makeZip } from "@/lib/zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!botAuthorized(req)) return NextResponse.json({ error: "Bad or missing team setup code" }, { status: 401 });
  const os = new URL(req.url).searchParams.get("os") === "mac" ? "mac" : "windows";
  return new Response(Buffer.from(makeZip(botEntries(os))), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="zt-lead-bot-${os}.zip"`, "Cache-Control": "private, no-store" },
  });
}
