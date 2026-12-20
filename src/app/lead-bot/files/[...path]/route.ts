/** Download a stored run file. Behind the team sign-in (middleware). */
import { streamFile } from "@/lib/leadbot";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const pathname = path.map(decodeURIComponent).join("/");
  const r = await streamFile(pathname);
  if (!r) return new Response("Not found", { status: 404 });
  return new Response(r.stream, {
    headers: {
      "Content-Type": r.blob.contentType,
      "Content-Disposition": `attachment; filename="${pathname.split("/").pop()}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
