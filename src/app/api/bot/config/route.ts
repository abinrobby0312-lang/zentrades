/** Where the background agent checks in and picks up Run-now requests (Supabase address and public key). */
import { NextResponse } from "next/server";
import { botAuthorized } from "@/lib/leadbot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!botAuthorized(req)) return NextResponse.json({ error: "Bad or missing team key" }, { status: 401 });
  return NextResponse.json({ supabaseUrl: process.env.SUPABASE_URL ?? null, supabaseKey: process.env.SUPABASE_PUBLISHABLE_KEY ?? null });
}
