# ZenTrades Lead Bot

The team app for the ZenTrades lead bot (Next.js on Vercel).

- **Lead Bot** (`/lead-bot`): the computers running the bot, **Run now**, live progress, recent runs, leads, CSV export
  and Google Sheets links, and the one-line install commands.
- **Reports** (`/reports`): built from the bot's runs. Shows leads per day, trade, state, tier, software, size and
  intent, decision-maker coverage, and a per-SDR table, for the last 7, 30 or 90 days.

Both pages sit behind the team access code. The bot itself lives in [`zt-lead-bot/`](zt-lead-bot/README.md).

Environment (Vercel): `TEAM_ACCESS_CODE`, `TEAM_UPLOAD_KEY`, `BLOB_READ_WRITE_TOKEN`, `SUPABASE_URL`,
`SUPABASE_PUBLISHABLE_KEY`.

```bash
npm install
npm run dev
```
