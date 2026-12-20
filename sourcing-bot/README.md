# Seller Circle sourcing bot

Weekly lead-sourcing bot for Seller Circle's US/UK outbound. It was rebuilt from the
**OB System.MD** and **Sequential Workflow** docs in the Seller Circle Google Drive, because
the original bot only exists locally (`C:\Lead Generation\Bots`, `D:\outbound-os`).

It covers **Phases 1–2** of OB System.MD:

1. **Find leads** through four lanes.
2. **Gate** them against the ICP.
3. **Dedupe** against everything worked before and the do-not-contact list.
4. **Audit and score** each brand on its Amazon gaps.
5. **Budget** Apollo credits.
6. **Enrich** contacts.
7. **Write the week's list** in the exact MASTER LIST format.
8. **Optionally push** to Zoho's *Lead ingestion* module.

Phases 3–4 (campaign routing, the opened/clicked/delivered branches, LinkedIn and call tasks)
stay in Zoho Campaigns, as the doc says.

No dependencies. It needs Node 22.6 or newer.

## The four lanes

| Lane | Tag | Input file in the week's inbox | Rule |
|---|---|---|---|
| Apollo ICP sweep | `D2C` | `apollo*.csv` (Apollo export) | ICP filters; split by Amazon presence |
| Best Sellers Rank | `BSR 50` | `bsr_us.csv`, `bsr_uk.csv` (Helium 10 Black Box / Xray) | BSR 51–150 in the 6 categories, not sold by Amazon |
| New releases | `New releases` | `new_releases*.csv` (Helium 10) | ≤ 6 months old, 100–3,000 units/mo |
| High intent | `High Intent` | `high_intent*.csv` (one row per signal) | Signals need a proof URL; signal score ≥ 15 |

The six categories are Beauty & Personal Care, Grocery & Gourmet, Health & Household,
Home & Kitchen, Pet Supplies, and Sports & Outdoors.

The country comes from a `Country` or `Marketplace` column, or from the file suffix (`_us` / `_uk`).
The high-intent sheet uses these columns: `Brand, Website, Country, Category, Signal Type,
Signal Note, Signal URL, Signal Date` (plus `# Employees, Annual Revenue, ASIN` if known).

## Rules carried over from the docs

- **Never repeat an account.** Anything in `history/worked_accounts.csv` is skipped, unless its
  proven signals score ≥ 25, in which case it comes back tagged `Re-engage`.
- **Suppression runs first.** Emails or domains in `history/suppression.csv` are removed before
  anything else. Drop your unsubscribe and bounce exports there.
- **One row per brand.** A brand found in several lanes is kept once, in priority order
  High Intent > BSR > New releases > D2C, with the other lanes noted.
- **Apollo credits.** 1,000 for the US and 1,000 for the UK, capped at 250 per country per week
  and split across lanes (D2C 30%, BSR 25%, New releases 15%, High Intent 30%). Credits a lane
  can't use go to the best-scoring accounts in other lanes. Contacts that already have an email
  cost nothing. Credits spent are tracked in `history/credit_ledger.csv`.
- **Agencies and resellers are dropped**, along with Amazon 1P sellers and enterprise brands.
- **Nothing sends.** The bot never emails anyone. It only builds the list and, with `--push`,
  writes it to the CRM.

## Run it

Weekly folder layout (the `data/` and `out/` folders are gitignored, so lead data stays out of git):

```
sourcing-bot/data/inbox/2026-W51/   apollo_us.csv, bsr_us.csv, bsr_uk.csv, new_releases_us.csv, high_intent_us.csv
sourcing-bot/data/history/          worked_accounts.csv, suppression.csv, credit_ledger.csv
```

Try it on the fictional sample data:

```bash
cd sourcing-bot && npm run sample
```

Dry run for a week. This makes no API calls, plans the credits and writes the list:

```bash
cd sourcing-bot && npm run source -- --week 2026-W51
```

Live run. This spends Apollo credits, pushes to Zoho, and records the accounts and credits in history:

```bash
cd sourcing-bot && APOLLO_API_KEY=... ZOHO_CLIENT_ID=... ZOHO_CLIENT_SECRET=... ZOHO_REFRESH_TOKEN=... npm run source -- --week 2026-W51 --enrich --push --record
```

Flags:
- `--enrich` calls Apollo.
- `--push` writes to Zoho.
- `--record` appends the delivered accounts to history so they're never sourced again.
  Use it once the list is final.
- `--config`, `--data`, `--inbox` and `--out` override the default paths.

Zoho options: `ZOHO_ACCOUNTS_DOMAIN` (default `https://accounts.zoho.com`, use `.eu` / `.in` if
your account is hosted there) and `ZOHO_API_DOMAIN`.

Each run writes three files to `out/<week>/`:
- `master_list.csv`: MASTER LIST columns plus Score, Tier and Founder Review, one row per contact.
- `rejected.csv`: every dropped brand and why.
- `summary.md`: the funnel, credits, what needs a human, and the top rejection reasons.

```bash
cd sourcing-bot && npm test
```

## Before the first live run

1. **Zoho field names.** `src/connectors/zoho.ts` → `FIELD_MAP` uses guessed API names for the
   *Lead ingestion* module (`Brand_Name`, `Source_Tag`, …). Check them in Zoho under
   Setup → Developer Hub → APIs → API Names, and check the module API name in
   `config/sourcing.config.json`.
2. **Apollo endpoints.** The bot uses `mixed_companies/search` (find a website from a brand name),
   `mixed_people/api_search` (find people) and `people/match` (reveal an email, which costs 1 credit).
   Check them against Apollo's current API docs.
3. **Load history.** Export the old sourced and consolidated sheets (e.g. `SellerCircle_Leads_Consolidated`,
   MASTER LIST) into `history/worked_accounts.csv`, and the unsubscribe list into `suppression.csv`.
   The breakdown PDF flagged 19 unsubscribed addresses sitting in the India book.

## ASSUMPTIONS (not stated in the docs; change them in config)

- **BSR range 51–150.** OB System.MD says "below rank 50". The Outbound OS notes say "BSR 51–150".
- **ICP thresholds.** Revenue $1M–$100M and 5–500 employees. The only ICP doc in Drive is for India
  (₹1 Cr+), so the US/UK numbers were inferred from past sourced lists.
- **"Mid-performing" new release.** ≤ 6 months old and 100–3,000 units a month.
- **Score weights.** The docs name a "fixed 100-point model" but don't give its weights. This
  version uses fit 40 / Amazon gap 30 / intent 30, Tier 1 ≥ 70, founder review ≥ 85. See `src/score.ts`.
- **Two contacts per account** (`enrichment.contactsPerAccount`). The Sequential Workflow says 4–5
  decision-makers, but at 250 credits a week that would cover only about 50 brands.
- **Amazon audit columns.** Helium 10 exports don't include A+ content, video, Brand Store or
  Sponsored Ads, so those rows stay `Needs audit` until someone fills the audit in.
  Gap points only count once those fields are known.
