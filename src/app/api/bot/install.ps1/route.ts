/**
 * The one-line install script for Windows, with this app's address filled in. Public on purpose: it holds no
 * key and installs nothing until the teammate gives it the team setup code from the (signed-in) Lead Bot page.
 */
import { headers } from "next/headers";
import { publicOrigin } from "@/lib/leadbot";
import { installScript } from "@/lib/botbundle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const body = installScript("windows", publicOrigin(await headers(), new URL(req.url).origin));
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
