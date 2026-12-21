"use client";
/**
 * "Sync to my Google Sheet": a short Apps Script the SDR pastes into their own sheet once. It adds a ZenTrades menu;
 * nothing happens until they click "Sync leads", which appends only rows their sheet doesn't have yet.
 */
import { useState } from "react";

export function syncScript(sdr: string, feed: string): string {
  return `// ZenTrades lead sync for ${sdr}.
// Adds a "ZenTrades" menu to this sheet. Nothing runs on its own: rows are added only when you click Sync leads.
const FEED = ${JSON.stringify(feed)};
const TAB = "ZenTrades leads"; // the tab the leads go to (created if missing)

function onOpen() {
  SpreadsheetApp.getUi().createMenu("ZenTrades").addItem("Sync leads", "syncLeads").addToUi();
}

function syncLeads() {
  const ui = SpreadsheetApp.getUi();
  const res = UrlFetchApp.fetch(FEED, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) {
    ui.alert("Sync failed (" + res.getResponseCode() + "). Copy a fresh script from the Lead Bot page.");
    return;
  }
  const rows = Utilities.parseCsv(res.getContentText());
  const header = rows.shift();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(TAB) || ss.insertSheet(TAB);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight("bold");
    sh.setFrozenRows(1);
  }
  // A row is new if this company + decision-maker isn't in the tab yet.
  const key = (r) => [r[1], r[19], r[20], r[21]].join("|").toLowerCase();
  const last = sh.getLastRow();
  const have = new Set(last > 1 ? sh.getRange(2, 1, last - 1, header.length).getDisplayValues().map(key) : []);
  const fresh = rows.filter((r) => r.length === header.length && !have.has(key(r)));
  if (fresh.length) sh.getRange(last + 1, 1, fresh.length, header.length).setNumberFormat("@").setValues(fresh);
  ui.alert(fresh.length ? fresh.length + " new rows added to \\"" + TAB + "\\"." : "Already up to date.");
}
`;
}

export function SyncSetup({ feeds, initial }: { feeds: Record<string, string>; initial?: string }) {
  const sdrs = Object.keys(feeds);
  const [sdr, setSdr] = useState(initial && feeds[initial] ? initial : sdrs[0]);
  const [copied, setCopied] = useState(false);
  if (!sdrs.length) return <p className="p-4 text-sm text-muted">Available after the first run.</p>;
  const script = syncScript(sdr, feeds[sdr]);
  const copy = async () => { await navigator.clipboard.writeText(script); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  return (
    <div className="p-4 text-sm">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label htmlFor="sync-sdr" className="text-muted">Leads of</label>
        <select id="sync-sdr" value={sdr} onChange={(e) => { setSdr(e.target.value); setCopied(false); }}
          className="rounded-md border border-line bg-white px-2 py-1.5 text-sm">
          {sdrs.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button type="button" onClick={copy} className="rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-dark">
          {copied ? "Copied ✓" : "Copy sync script"}
        </button>
      </div>
      <ol className="mb-3 list-decimal space-y-1 pl-5 text-muted">
        <li>Open your Google Sheet, then <b>Extensions → Apps Script</b>.</li>
        <li>Delete what&apos;s there, paste the script and click <b>Save</b> (the disk icon).</li>
        <li>Reload the sheet. A <b>ZenTrades</b> menu appears: click <b>ZenTrades → Sync leads</b>.</li>
        <li>The first time, Google asks you to allow the script (Review permissions → your account → Allow).</li>
      </ol>
      <p className="mb-2 text-xs text-muted">
        Leads go to a tab called &quot;ZenTrades leads&quot;, one row per decision-maker, in the team&apos;s column order. Each sync adds only
        rows that aren&apos;t there yet (last 30 days), so sync after each run. Nothing is ever added without your click. The script holds a
        private link to {sdr}&apos;s leads: keep the sheet inside the team.
      </p>
      <details className="text-xs">
        <summary className="cursor-pointer text-muted">Show the script</summary>
        <pre className="mt-1 max-h-64 overflow-auto rounded border border-line bg-canvas p-2 font-mono text-[11px]">{script}</pre>
      </details>
    </div>
  );
}
