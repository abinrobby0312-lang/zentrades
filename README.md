# ZenTrades Lead Bot

The team app for the ZenTrades lead bot (Next.js on Vercel).

- **Lead Bot** (`/lead-bot`): the computers running the bot, **Run now**, live progress, recent runs, leads, downloads
  (lead sheet in the team's columns, HubSpot import files), **Sync to Google Sheet** (Google sign-in), and the
  one-line install commands.
- **Reports** (`/reports`): built from the bot's runs. Shows leads per day, trade, state, tier, software, size and
  intent, decision-maker coverage, and a per-SDR table, for the last 7, 30 or 90 days.

Both pages sit behind Sign in with Google, open only to the email domains in `ALLOWED_EMAIL_DOMAINS` (or the
addresses in `ALLOWED_EMAILS`). Until those and the Google client are set, the old team access code still guards them. The bot itself lives in [`zt-lead-bot/`](zt-lead-bot/README.md).

Environment (Vercel): `ALLOWED_EMAIL_DOMAINS` (e.g. your company domain), `TEAM_UPLOAD_KEY`, `BLOB_READ_WRITE_TOKEN`, `SUPABASE_URL`,
`SUPABASE_PUBLISHABLE_KEY`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (sign-in and Sync to Google Sheet (a Google
Cloud OAuth client of type Web application, Sheets API enabled, redirect URI `<site>/lead-bot/google/callback`, used by both).
Google access is kept only as a short-lived token in an encrypted cookie in the SDR's browser; no refresh token is stored.

```bash
npm install
npm run dev
```
