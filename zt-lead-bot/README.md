# ZenTrades lead bot (local)

Runs the **zt-daily-lead-sourcing** logic (skill v2.1, from 1 Dec 2026) as a plain Node program on your own
computer. Windows Task Scheduler (or cron) runs it once a day. No Claude session and no browser extension: it drives
a local **Chromium** browser (Chrome or Edge work too) in the background. **Budget: $0.** It uses no paid API.

Each day it delivers **50 new qualified residential plumbing, electrical and HVAC shops** (1–50 staff, US + Canada,
no Quebec), with their named decision-makers. Everything is deduped read-only against HubSpot portal 45865556 and
written as HubSpot-import-ready files. You import them yourself, as before.

## What changed from the Claude version

The rules are the same. Claude in Chrome is replaced by a headless Chromium the bot drives itself:

| Skill step | Claude version | This bot |
|---|---|---|
| 0 Preflight | Claude in Chrome + HubSpot logged in | Starts Chromium and checks the HubSpot token; **stops** if either fails (never a partial batch) |
| 0a Trade priority | Asks you each run | `--mix even/electrical/plumbing/hvac/E:P:H`, or `ZT_MIX` in `.env`; unattended runs use the even split and say so |
| 0b Dropdown check | Reads properties in the page | Reads them through the HubSpot API, and lists any option that changed |
| 1 Raw leads | Google Maps in the browser | **Google Maps in Chromium**: searches each trade term × metro and scrolls the results. Obvious rejects (no website, franchise, wrong trade) are dropped from the result card; the rest get their place page opened. Metros rotate across time zones |
| Intent | Scroll Google reviews sorted Newest | Same: opens Reviews, sorts **Newest**, scrolls until a review is older than 60 days (up to 40). `+` only when all loaded reviews are recent. Review text is read in full: a named tool (Jobber, ServiceTitan, ...) confirms the competitor with the Maps link, and billing mentions are quoted in Lead Notes |
| 4b Software scan | Chrome scan of links, iframes, scripts | Renders the homepage plus up to 5 pay/book/portal/careers/about pages in Chromium and checks every link, iframe **and every script or request the page loads** (catches booking widgets added by JavaScript). Never infers from a generic "Book Online" |
| 4c Personas | Site, BBB, licences, LinkedIn, Facebook | Site (text + JSON-LD, and the usual /about, /team, /contact pages even when not linked), BBB Principal Contacts (read through Chromium), and Google owner replies signed with a name and title. Decision-maker titles only, each with its source link. Never invented |
| 5 HubSpot check | Filters in the UI | **CRM Search API, read-only**, four layers (below). Check it against your portal with `npm run check-hubspot` |
| 8 Delivery | Files sent in chat | Files written to `out/<date>/` |
| Master reference | Project doc `claude/zt_master_reference.csv` | `data/zt_master_reference.csv` (same rule: Void / Rejected / Backlog listed, delivered leads not) |

### HubSpot dedupe

Every lead goes through four read-only checks before it can be delivered. Any HubSpot error stops the run, so no
file is ever written without the full check:

1. **Domain** on Company Domain Name, every "Company domain 2/3" property and Website URL, in every common spelling
   (`acme.com`, `www.acme.com`, `https://acme.com/`, `http://www.acme.com`, ...).
2. **Phone** on companies *and* contacts (phone and mobile), using HubSpot's normalized phone field when your portal
   has it, plus the formats people type: `(617) 555-0101`, `617.555.0101`, `+1 617-555-0101`, `6175550101`, with
   extensions ignored.
3. **Contact email domain**: any contact at that domain voids the company.
4. **Name**: the same name and city (ignoring LLC/Inc, apostrophes and "&") voids. A shared name word in the same
   city is flagged "Possible HubSpot match" in Lead Notes, with the record id, for you to check.

Searches are read to the last page, not just the first 100 results.

**Check it against your portal before trusting a run** (read-only, takes a minute):

```bash
npm run check-hubspot
```

It takes 25 of your newest HubSpot companies and pretends each is a fresh lead, testing each layer on its own: the
domain alone, the phone alone (typed differently from how HubSpot has it), and name + city. It prints PASS, or lists
every record that would have slipped through, and saves the report to `out/hubspot-check-<date>.txt`. You can also
test specific ones you know are in HubSpot:

```bash
npm run check-hubspot -- --domains acme.com,bobsplumbing.com --phones "(617) 555-0101"
```

`--sample 60` tests more records. If anything is missed, send me the report: usually it's a domain kept in a
property the bot doesn't know about yet.

**HubSpot stays read-only in code.** The client refuses every call except reads and searches, and the token
should only have read scopes.

## Install (recommended): one command

Sign in to the team app's **Lead Bot** page and copy the command for your computer. It already holds the team setup
code. Paste it into **Terminal** (Mac) or **PowerShell** (Windows) and press Enter:

```bash
curl -fsSL https://<team app>/api/bot/install.sh | bash -s -- ZT1....
```

```powershell
$env:ZT_SETUP_CODE='ZT1....'; irm https://<team app>/api/bot/install.ps1 | iex
```

It asks for your name and, optionally, a HubSpot token (read-only). Then it does the rest:

- downloads the bot into `~/Library/Application Support/ZenTrades Lead Bot` (Mac) or `%LOCALAPPDATA%\ZenTrades Lead Bot` (Windows);
- gets its own Node.js 22 from nodejs.org (checksum checked) and the browser driver; the bot drives the Chrome or Edge
  already on the computer;
- runs the setup check (`doctor`);
- starts the **background agent**, now and at every login: a launchd agent on Mac, a sign-in task with no window on Windows.

**No HubSpot token?** Press Enter at that question (or leave `HUBSPOT_TOKEN` empty, or set `ZT_HUBSPOT=off`). The bot
then runs without the HubSpot check: everything else is the same, including the team list (no two SDRs get the same
shop) and the bot's own memory (it never repeats a lead). Each run's summary says "HubSpot check OFF", so check for
existing HubSpot records before importing. Add a token to `.env` later to turn the check on.

No admin rights and no installer file, so there is nothing for Gatekeeper or SmartScreen to block. To update the bot,
run the same command again: your settings and leads are kept.

**The background agent** (`src/agent.ts`, `bot agent`) is all the "interface" there is:

- runs start only from **Run now** on the Lead Bot page (`ZT_RUN_AT=off`, the default). To add a daily run, install
  with a time, e.g. `ZT_RUN_AT=07:30` before the install command; if the computer is off then, it runs as soon as it's
  on. Reinstalling without a time switches the daily run off;
- it checks in every minute, so the Lead Bot page shows the computer as online, running or offline; while a batch
  runs, the page shows a progress bar, the current step and the last log lines;
- each computer is known by a fixed ID (a hash of the Mac's hardware UUID or Windows' MachineGuid), so a reinstall or
  a renamed computer keeps its row and last-run date on the Lead Bot page, and doesn't run the daily batch twice in one
  day. The name shown is the computer's own name (`ZT_MACHINE_NAME` overrides it);
- a batch whose log hasn't moved for 30 minutes of awake time (`ZT_STALL_MIN`) is stopped and reported as failed, so
  a stuck browser can't hold the computer for hours. Time the computer spends asleep doesn't count;
- **Run now** on the Lead Bot page starts a batch on that SDR's computer within about a minute. A computer that is off
  picks up the request when it's next on (within 12 hours). Runs always happen on the SDR's own computer and internet
  connection, never on the server.

Logs: `logs/agent.log` (the agent) and `logs/<date>.log` (each batch). Check a computer with `bot doctor`.

Remove: `bash ~/"Library/Application Support/ZenTrades Lead Bot/scripts/uninstall-mac.sh"` or
`powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\ZenTrades Lead Bot\scripts\uninstall-windows.ps1"`.
Both keep your leads (`out/`).

**How Run now travels.** The page writes a request to the team's Supabase database; the agent claims it on its next
check-in and reports how it went. The tables are closed to the public key: every call goes through a database
function that checks the team key. The agent gets the database address and public key from the team app
(`/api/bot/config`). Run files themselves still go to the team app's Blob storage, as before.

`.github/workflows/lead-bot-install.yml` tests both installs on real Mac and Windows machines whenever `zt-lead-bot/`
changes: install, agent running, reinstall keeps settings, uninstall keeps leads.

## Team app (shared output)

The one-line install links the bot to the team app with the **team setup code** (`ZT_SETUP_CODE` in `.env`). The zip
downloads on the Lead Bot page instead come with `ZT_TEAM_URL` and `ZT_TEAM_KEY` already in `.env`; you add your
`HUBSPOT_TOKEN` and `ZT_SDR_NAME`. Either way:

- **Before each run** the bot fetches the shops teammates already delivered, rejected or found in HubSpot, and
  skips them, so no two people source the same shop. If the team app can't be reached, the run stops rather than
  risk a duplicate. Qualified spares (Backlog) stay open to everyone.
- **After each run** it uploads the files and leads. The Lead Bot page shows your output and the whole team's,
  with downloads. If the upload fails, your files are still in `out/<date>/`: `npm run upload -- --date <date>`.
- `npm run check-hubspot` results are shared too, so the team can see whose dedupe was verified.
- Test runs (`--skip-hubspot-test-only`) are never shared.

Without those three settings the bot runs solo, exactly as below.

## Manual setup on Mac (zip)

Same as Windows, with these differences: the browser is Google Chrome (or Edge for Mac), commands run in Terminal,
and the daily schedule is:

```bash
bash scripts/install-mac-schedule.sh 07:30
```

It installs a launchd job (runs when the Mac wakes if it was asleep). `bash scripts/install-mac-schedule.sh --remove`
takes it off. Logs go to `logs/`.

## Manual setup (once, on your Windows PC, zip)

1. Install **Node.js 22 LTS** (22.6 or newer) from nodejs.org.
2. Copy this `zt-lead-bot` folder to your PC, e.g. `C:\Lead Generation\zt-lead-bot`, and install its one
   dependency (Playwright, which drives the browser), from that folder:

```bash
npm install
```

3. A browser. **Edge is already on every Windows PC and works as is**, and so does Google Chrome. If you'd rather use
   a separate Chromium just for the bot, run `npx playwright install chromium` (about 150 MB, once). The bot tries
   Playwright's Chromium, then Chrome, then Edge. To pick one, set `ZT_CHROMIUM_CHANNEL=msedge` (or `chrome`) or
   `ZT_CHROMIUM_PATH=` in `.env`.
4. Create the HubSpot token: Settings → Integrations → Private Apps, an app with **read** scopes only:
   `crm.objects.companies.read`, `crm.objects.contacts.read`, `crm.schemas.companies.read`,
   `crm.schemas.contacts.read`. Copy `.env.example` to `.env` and paste the token in. `.env` is gitignored.
   No Google key is needed.
5. Do a first run by hand, from the `zt-lead-bot` folder (`npm run daily:headed` shows the browser window, handy the first time):

```bash
npm run daily
```

6. Copy your current `claude/zt_master_reference.csv` from the Claude project into `data\zt_master_reference.csv`,
   so nothing already worked comes back. Also put earlier `ZT_leads_*_import.csv` files in `out\<date>\`.
7. Schedule it daily. In PowerShell, from the `zt-lead-bot` folder:

```bash
powershell -ExecutionPolicy Bypass -File scripts\install-windows-task.ps1 -At 07:30
```

The PC has to be on (or wake) at that time. The task runs late if it was missed.
Logs go to `logs\<date>.log`. On Mac or Linux, use cron instead: `30 7 * * * /path/to/zt-lead-bot/scripts/run-daily.sh`.

## Each run writes

`out/<date>/`:
- `ZT_leads_<date>.xlsx`, with tabs **Import Ready** (the 30 columns, with dropdown validation), **Personas**,
  **Field Values**, **Scoring Rules** and **Master Reference**.
- `ZT_leads_<date>_import.csv`: the 30 company columns.
- `ZT_contacts_<date>_import.csv`: one row per decision-maker. Import after companies; they associate by Company Domain Name.
- `ZT_rejects_<date>.csv`: every Rejected / Void / Backlog lead with its reason.
- `summary.txt`: the funnel, the trade split used, decision-maker coverage (0 / 1 / 2+ and repeated company
  email/phone), anything short of target, dropdown changes, and the pre-send check result.

If the pre-send checks fail (short of 50, a duplicate, an invalid dropdown value, a contact without email or phone),
the run exits with an error and `summary.txt` says why.

## Options

```bash
npm run daily -- --mix electrical
```

Other options:
- `--mix plumbing`, `--mix hvac`, or `--mix 20:15:15` for a custom Electrical:Plumbing:HVAC split.
- `--date YYYY-MM-DD`.
- `--metros 4` sets metros per round. `--rounds 12` sets the maximum rounds before giving up short (it stops as soon as it has 50).
- `--no-bbb` skips BBB lookups.
- `--headed` shows the Chromium window instead of running it in the background.

## Limits to know

- **Google may show a human check** ("unusual traffic") if it sees too many searches. The bot never solves or
  bypasses it: it stops Maps for that run, says so in `summary.txt`, and delivers what it has (short of 50 is
  reported, not hidden). It goes one tab at a time with a pause between actions to keep this rare. If it happens,
  re-run later, run `npm run daily:headed` once, or lower `--metros`. Tune pauses in `config/zt.config.json` → `browser`.
- **Maps markup changes.** The page selectors live in one place, `src/sources/maps.ts`. If Google changes its page
  and runs come back with 0 raw leads, that's the file to update.
- **A run takes a while** (often 30–60 minutes), since it reads pages like a person would. Schedule it early.
- **Sites behind Cloudflare** or other bot checks are not bypassed. Those leads get `Check Site` and an instruction
  in Lead Notes, as in the skill.
- **Every delivered account has a named decision-maker** (owner, president, GM, ...). Accounts without one are
  rejected ("No named decision-maker"), listed in the rejects file and not checked again. Names come from the
  website, Google owner replies and BBB only (licence lookups, LinkedIn and Facebook are not automated), so most
  businesses are dropped and a run searches more cities: expect longer runs, and a short run is reported, not padded.
- **Time zone** is the state's main zone. For split states (TN, KY, IN, FL panhandle, TX west, ...) confirm on the call.
- **Rules expire 31 Dec 2026.** After that the bot refuses to run until `config/zt.config.json` is updated.

## Budget: $0

No paid service is used: no Google Places API, no Apollo, no scraping service. Google Maps, company websites and BBB
are read in the browser, and HubSpot reads are part of your existing HubSpot plan. The only cost is your PC being
on while it runs.

## Tests

```bash
npm test
```

The tests run the whole pipeline against a fake browser, fake websites, BBB and HubSpot, and drive a real Chromium
against local Maps-like pages (skipped if Playwright isn't installed). They check that HubSpot
is never written to, that delivered leads never come back, and that the workbook is valid.
