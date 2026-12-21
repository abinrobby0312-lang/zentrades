import { exportQueryString, signExport } from "@/lib/export";
import { CopyButton } from "./copy-button";

/**
 * One run's exports: leads and contacts as CSV, and "Sheets", which copies an =IMPORTDATA formula
 * (a signed link to this run's leads) to paste in cell A1 of a Google Sheet.
 */
export function RunExport({ origin, run }: { origin: string; run: string }) {
  const link = "mr-3 text-xs text-steel hover:underline";
  const q = (type: "leads" | "contacts") => `/lead-bot/export?${exportQueryString({ type, run })}`;
  const sig = signExport({ type: "leads", run });
  const formula = sig ? `=IMPORTDATA("${origin}/api/bot/export?${exportQueryString({ type: "leads", run })}&sig=${sig}")` : null;
  return (
    <>
      <a className={link} href={q("leads")} title="This run's leads as CSV">Leads CSV</a>
      <a className={link} href={q("contacts")} title="This run's decision-makers as CSV">Contacts CSV</a>
      {formula && <CopyButton text={formula} label="Sheets" className={link} />}
    </>
  );
}
