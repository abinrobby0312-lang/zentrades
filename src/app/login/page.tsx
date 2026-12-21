import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { Card, btnPrimary } from "@/components/ui";
import { TEAM_COOKIE, SESSION_DAYS, codeCookieValue, googleLoginReady } from "@/lib/team-auth";

export const dynamic = "force-dynamic";

const safeNext = (n: string) => (/^\/(lead-bot|reports)/.test(n) ? n : "/lead-bot");

async function signIn(form: FormData) {
  "use server";
  const next = safeNext(String(form.get("next") || "/lead-bot"));
  if (googleLoginReady()) redirect(`/login?next=${encodeURIComponent(next)}`);
  const value = await codeCookieValue();
  if (!value || String(form.get("code") ?? "") !== process.env.TEAM_ACCESS_CODE) redirect(`/login?error=1&next=${encodeURIComponent(next)}`);
  // Secure on https (Vercel); a plain-http local preview would otherwise drop the cookie.
  const https = ((await headers()).get("x-forwarded-proto") ?? "").startsWith("https");
  (await cookies()).set(TEAM_COOKIE, value, { httpOnly: true, secure: https, sameSite: "lax", maxAge: SESSION_DAYS * 86400, path: "/" });
  redirect(next);
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17z" />
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; out?: string }> }) {
  const { next: rawNext = "/lead-bot", error, out } = await searchParams;
  const next = safeNext(rawNext);
  const google = googleLoginReady();
  return (
    <div className="mx-auto mt-16 max-w-sm">
      <Card title="Team sign-in">
        {google ? (
          <div className="space-y-3 p-4">
            <p className="text-sm text-muted">The lead bot pages show real leads. Sign in with your work Google account.</p>
            <a href={`/login/google?next=${encodeURIComponent(next)}`}
              className="flex w-full items-center justify-center gap-3 rounded-md border border-line bg-white px-3 py-2 text-sm font-medium text-ink hover:bg-canvas">
              <GoogleMark /> Sign in with Google
            </a>
            {error && <p className="text-sm text-rose-700">{error === "1" ? "Sign-in didn't work. Try again." : error}</p>}
            {out && !error && <p className="text-sm text-muted">You&apos;re signed out.</p>}
          </div>
        ) : process.env.TEAM_ACCESS_CODE ? (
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
            Not set up yet. In Vercel → Project → Settings → Environment Variables, add <code>GOOGLE_CLIENT_ID</code>,{" "}
            <code>GOOGLE_CLIENT_SECRET</code>, <code>ALLOWED_EMAIL_DOMAINS</code> (your company&apos;s email domain) and{" "}
            <code>TEAM_UPLOAD_KEY</code>, then redeploy.
          </p>
        )}
      </Card>
    </div>
  );
}
