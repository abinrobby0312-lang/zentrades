/** Sync to Google Sheet: the SDR signs in with Google and picks a sheet; only new rows are added. */
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { exportQueryString, parseExport, runsFor, sheetRows } from "@/lib/export";
import { SHEET_COOKIE, TOKEN_COOKIE, googleConfig, liveSession, redirectUri, unseal, type GoogleSession } from "@/lib/google";
import { publicOrigin } from "@/lib/leadbot";
import { Card, PageHeader, btnGhost, btnPrimary } from "@/components/ui";
import { signOutGoogle } from "./actions";
import { SyncForm } from "./sync-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sync to Google Sheet · ZenTrades Lead Bot" };

export default async function Sync({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = parseExport(new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "gerror") as [string, string][]))
    ?? { type: "sheet" as const, days: 30 };
  const query = exportQueryString({ ...q, type: "sheet" });
  const here = `/lead-bot/sync?${query}`;
  const connectHref = `/lead-bot/google/connect?next=${encodeURIComponent(here)}`;
  const jar = await cookies();
  const session = liveSession(unseal<GoogleSession>(jar.get(TOKEN_COOKIE)?.value));
  const savedSheet = jar.get(SHEET_COOKIE)?.value ?? null;
  const cfg = googleConfig();
  const origin = publicOrigin(await headers());
  const runs = (await runsFor({ ...q, type: "sheet" })) ?? [];
  const rows = sheetRows(runs).length;
  const what = q.run ? `${runs[0]?.sdr ?? "This"}'s run of ${runs[0]?.date ?? "?"}` : `${q.sdr ? `${q.sdr}'s` : "The whole team's"} leads, last ${q.days} days`;

  return (
    <div className="max-w-2xl">
      <PageHeader title="Sync to Google Sheet" subtitle={`${what}: ${rows} row${rows === 1 ? "" : "s"} (one per decision-maker, team columns).`}
        action={<Link className={btnGhost} href="/lead-bot">Back to Lead Bot</Link>} />
      {sp.gerror && <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{sp.gerror}</div>}

      {!cfg ? (
        <Card title="Google sign-in isn't set up yet">
          <div className="space-y-2 p-4 text-sm text-muted">
            <p>An admin does this once (about 10 minutes):</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>In Google Cloud Console, create a project (or use one), and enable the <b>Google Sheets API</b>.</li>
              <li>OAuth consent screen: User type <b>Internal</b> (your Google Workspace), app name &quot;ZenTrades Lead Bot&quot;, scope <code>…/auth/spreadsheets</code>.</li>
              <li>Credentials → Create credentials → OAuth client ID → <b>Web application</b>. Authorized redirect URI:
                <code className="mt-1 block select-all break-all rounded border border-line bg-canvas p-1.5 text-xs text-ink">{redirectUri(origin)}</code></li>
              <li>In Vercel → Project → Settings → Environment Variables, add <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code>, then redeploy.</li>
            </ol>
            <p>Until then, use <b>Download → Lead sheet</b> and import the file into Google Sheets.</p>
          </div>
        </Card>
      ) : !session ? (
        <Card title="Step 1: sign in with Google">
          <div className="space-y-3 p-4 text-sm">
            <p className="text-muted">Sign in with the Google account that owns (or can edit) your sheet. The Lead Bot asks only for Google Sheets access, keeps it for up to an hour in this browser, and writes only when you press Sync.</p>
            <a href={connectHref} className={btnPrimary}>
              <svg className="h-4 w-4" viewBox="0 0 48 48" aria-hidden><path fill="#fff" d="M44.5 20H24v8.5h11.8C34.7 33.9 30.1 37 24 37c-7.2 0-13-5.8-13-13s5.8-13 13-13c3.1 0 5.9 1.1 8.1 2.9l6.4-6.4C34.6 4.1 29.6 2 24 2 11.8 2 2 11.8 2 24s9.8 22 22 22c11 0 21-8 21-22 0-1.3-.2-2.7-.5-4z"/></svg>
              Sign in with Google
            </a>
          </div>
        </Card>
      ) : (
        <Card title="Choose where the leads go" action={
          <form action={signOutGoogle}><input type="hidden" name="back" value={here} /><button className="text-xs text-steel hover:underline">Sign out of Google</button></form>}>
          <div className="p-4"><SyncForm query={query} savedSheet={savedSheet} connectHref={connectHref} rowCount={rows} /></div>
        </Card>
      )}
    </div>
  );
}
