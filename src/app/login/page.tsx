import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { accessConfigured, teamCookieName, teamCookieValue } from "@/lib/leadbot";
import { Card, btnPrimary } from "@/components/ui";

export const dynamic = "force-dynamic";

async function signIn(form: FormData) {
  "use server";
  const next = String(form.get("next") || "/lead-bot");
  if (String(form.get("code") ?? "") !== process.env.TEAM_ACCESS_CODE) redirect(`/login?error=1&next=${encodeURIComponent(next)}`);
  // Secure on https (Vercel); a plain-http local preview would otherwise drop the cookie.
  const https = ((await headers()).get("x-forwarded-proto") ?? "").startsWith("https");
  (await cookies()).set(teamCookieName, teamCookieValue(), { httpOnly: true, secure: https, sameSite: "lax", maxAge: 60 * 60 * 24 * 30, path: "/" });
  redirect(next.startsWith("/") ? next : "/lead-bot");
}

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next = "/lead-bot", error } = await searchParams;
  return (
    <div className="mx-auto mt-16 max-w-sm">
      <Card title="Team sign-in">
        {accessConfigured() ? (
          <form action={signIn} className="space-y-3 p-4">
            <p className="text-sm text-muted">The lead bot pages show real leads. Enter the team access code your admin shared.</p>
            <input type="hidden" name="next" value={next} />
            <input name="code" type="password" autoFocus required placeholder="Team access code"
              className="w-full rounded-md border border-line px-3 py-2 text-sm outline-none focus:border-steel" />
            {error && <p className="text-sm text-rose-700">That code didn&apos;t match.</p>}
            <button className={btnPrimary}>Sign in</button>
          </form>
        ) : (
          <p className="p-4 text-sm text-muted">
            Not set up yet. In Vercel → Project → Settings → Environment Variables, add <code>TEAM_ACCESS_CODE</code> (what
            teammates type here) and <code>TEAM_UPLOAD_KEY</code> (a long random string the bot uses), connect a Blob store,
            then redeploy.
          </p>
        )}
      </Card>
    </div>
  );
}
