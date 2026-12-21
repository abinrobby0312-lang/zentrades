import { exportQueryString } from "@/lib/export";
import { btn, menuItem } from "@/components/ui";
import { Dropdown } from "./menu";

/**
 * One run's Download button. "Sheet" is the team's sheet layout (one row per decision-maker); the CSVs and the
 * workbook are the HubSpot import files. "Sync to Google Sheet" writes it to the SDR's own sheet after Google sign-in.
 */
export function RunExport({ run, files = [], primary = false }: {
  run: string; files?: { name: string; pathname: string }[]; primary?: boolean;
}) {
  const q = (type: "leads" | "contacts" | "sheet") => `/lead-bot/export?${exportQueryString({ type, run })}`;
  const xlsx = files.find((f) => f.name.endsWith(".xlsx"));
  const buttonClass = primary
    ? `${btn} bg-brand text-white hover:bg-brand-dark`
    : `${btn} border border-line bg-white py-1 text-xs text-ink hover:bg-canvas`;
  const hint = "text-xs text-muted";
  const head = "px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted";
  return (
    <Dropdown label="Download" icon="download" buttonClass={buttonClass} panelClass="w-72">
      <div className={head}>For your sheet</div>
      <a className={`${menuItem} font-medium`} href={q("sheet")} download>Lead sheet <span className={hint}>CSV · team columns</span></a>
      <a className={menuItem} href={`/lead-bot/sync?${exportQueryString({ type: "sheet", run })}`}>Sync to Google Sheet <span className={hint}>sign in with Google</span></a>
      <div className="my-1 border-t border-line" />
      <div className={head}>HubSpot import files</div>
      <a className={menuItem} href={q("leads")} download>Companies <span className={hint}>CSV</span></a>
      <a className={menuItem} href={q("contacts")} download>Decision-makers <span className={hint}>CSV</span></a>
      {xlsx && <a className={menuItem} href={`/lead-bot/files/${xlsx.pathname}`} download>Workbook, all tabs <span className={hint}>Excel</span></a>}
    </Dropdown>
  );
}
