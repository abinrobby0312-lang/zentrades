import { exportQueryString, signExport } from "@/lib/export";
import { btn, menuItem } from "@/components/ui";
import { CopyButton } from "./copy-button";
import { Dropdown } from "./menu";

/**
 * One run's Download button: leads and contacts as CSV, the Excel workbook the bot made, and a Google Sheets
 * formula (=IMPORTDATA with a signed link to this run's leads) to paste in cell A1 of a new sheet.
 */
export function RunExport({ origin, run, files = [], primary = false }: {
  origin: string; run: string; files?: { name: string; pathname: string }[]; primary?: boolean;
}) {
  const q = (type: "leads" | "contacts") => `/lead-bot/export?${exportQueryString({ type, run })}`;
  const sig = signExport({ type: "leads", run });
  const formula = sig ? `=IMPORTDATA("${origin}/api/bot/export?${exportQueryString({ type: "leads", run })}&sig=${sig}")` : null;
  const xlsx = files.find((f) => f.name.endsWith(".xlsx"));
  const buttonClass = primary
    ? `${btn} bg-brand text-white hover:bg-brand-dark`
    : `${btn} border border-line bg-white py-1 text-xs text-ink hover:bg-canvas`;
  const hint = "text-xs text-muted";
  return (
    <Dropdown label="Download" icon="download" buttonClass={buttonClass} panelClass="w-64">
      <a className={menuItem} href={q("leads")} download>Leads <span className={hint}>CSV</span></a>
      <a className={menuItem} href={q("contacts")} download>Decision-makers <span className={hint}>CSV</span></a>
      {xlsx && <a className={menuItem} href={`/lead-bot/files/${xlsx.pathname}`} download>Workbook, all tabs <span className={hint}>Excel</span></a>}
      {formula && (
        <>
          <div className="my-1 border-t border-line" />
          <CopyButton text={formula} label="Copy Google Sheets formula" className={`${menuItem} font-medium text-steel`} />
          <p className="px-3 pb-2 text-[11px] leading-snug text-muted">Paste it in cell A1 of a new Google Sheet: the run&apos;s leads load in and stay linked.</p>
        </>
      )}
    </Dropdown>
  );
}
