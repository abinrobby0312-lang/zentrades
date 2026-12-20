# ZenTrades lead bot (local)

Runs the **zt-daily-lead-sourcing** logic (skill v2.1, from 1 Dec 2026) as a plain Node program on your own
computer. Windows Task Scheduler (or cron) runs it once a day. No Claude session, no browser extension.

Each day it delivers **50 new qualified residential plumbing, electrical and HVAC shops** (1–50 staff, US + Canada,
no Quebec), with their named decision-makers. Everything is deduped read-only against HubSpot portal 45865556 and
written as HubSpot-import-ready files. You import them yourself, as before.

## What changed from the Claude version

The rules are the same. The tools are swapped for ones that run without a browser:

| Skill step | Claude version | This bot |
|---|---|---|
| 0 Preflight | Claude in Chrome + HubSpot logged in | Checks both API keys; **stops** if HubSpot can't be read (never a partial batch) |
| 0a Trade priority | Asks you each run | `--mix even/electrical/plumbing/hvac/E:P:H`, or `ZT_MIX` in `.env`; unattended runs use the even split and say so |
| 0b Dropdown check | Reads properties in the page | Reads them through the HubSpot API, and lists any option that changed |
| 1 Raw leads | Google Maps in the browser | **Google Places API** (Text Search) per trade term × metro, with metros rotated across time zones |
| Intent | Scroll Google reviews sorted Newest | Places Details `reviews_sort=newest`. **Google only returns the 5 newest**, so the count tops out at `5+` (see Limits) |
| 4b Software scan | Chrome scan of links, iframes, scripts | Fetches the homepage plus up to 5 pay/book/portal/careers/about pages; same signature list; never infers from a generic "Book Online" |
| 4c Personas | Site, BBB, licences, LinkedIn, Facebook | Site (text + JSON-LD) and BBB Principal Contacts. Decision-maker titles only, each with its source link. Never invented |
| 5 HubSpot check | Filters in the UI | **CRM Search API, read-only**: domain on every "Company domain" property, phone in 3 formats, contact email domain, name + city + phone |
| 8 Delivery | Files sent in chat | Files written to `out/<date>/` |
| Master reference | Project doc `claude/zt_master_reference.csv` | `data/zt_master_reference.csv` (same rule: Void / Rejected / Backlog listed, delivered leads not) |

**HubSpot stays read-only in code.** The client refuses every call except reads and searches, and the token
should only have read scopes.

## Setup (once, on your Windows PC)

1. Install **Node.js 22 LTS** (22.6 or newer) from nodejs.org.
2. Copy this `zt-lead-bot` folder to your PC, e.g. `C:\Lead Generation\zt-lead-bot`. Nothing to install:
   the bot has no dependencies.
3. Create the keys:
   - **Google Places.** In Google Cloud Console, create a project, enable **Places API (New)** and **Places API**,
     and create an API key restricted to those two APIs. Billing must be on (see Cost).
   - **HubSpot.** In Settings → Integrations → Private Apps, create an app with **read** scopes only:
     `crm.objects.companies.read`, `crm.objects.contacts.read`, `crm.schemas.companies.read`,
     `crm.schemas.contacts.read`. Copy the token.
4. Copy `.env.example` to `.env` and paste both keys in. `.env` is gitignored.
5. Do a first run by hand, from the `zt-lead-bot` folder:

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
- `--metros 4` sets metros per round. `--rounds 4` sets the maximum rounds before giving up short.
- `--no-bbb` skips BBB lookups.

## Limits to know

- **Review count caps at 5+.** Google's API returns at most the 5 newest reviews, so "20+ reviews in 60 days"
  (High intent, 30 demand points) can't be seen. A busy shop shows `5+` and scores 15. Rank within a run still
  works; tiers skew lower than the browser version.
- **Sites behind Cloudflare** or other bot checks are not bypassed. Those leads get `Check Site` and an instruction
  in Lead Notes, as in the skill.
- **Personas come from the website and BBB only.** Licence lookups, LinkedIn and Facebook were browser steps and are
  not automated, so expect fewer named decision-makers. Rows without one say "no named decision-maker found".
- **Time zone** is the state's main zone. For split states (TN, KY, IN, FL panhandle, TX west, ...) confirm on the call.
- **Rules expire 31 Dec 2026.** After that the bot refuses to run until `config/zt.config.json` is updated.

## Cost (Google)

A day is roughly 100 Text Search calls (each up to 20 results) plus about 150 review lookups after the cheap
filters. Phone and website fields bill at Google's higher Text Search tier, so expect **roughly $5–10 a day at list
price**, minus the monthly free allowance. That's an estimate, not a quote: check Google Maps Platform pricing and
set a **budget alert** in Google Cloud before scheduling. `--metros 3` lowers the cost.

## Tests

```bash
npm test
```

The tests run the whole pipeline against fake Google, website, BBB and HubSpot responses. They check that HubSpot
is never written to, that delivered leads never come back, and that the workbook is valid.
