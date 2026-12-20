/**
 * Lane 1 — "D2C": general Apollo sweep using the ICP filters.
 * Input: Apollo people/company exports saved as apollo*.csv (one row per person is fine).
 * OB System.MD 1.2: split into brands with and without Amazon presence — both are kept,
 * and amazonPresence carries the split.
 */
import { pick } from "../csv.ts";
import type { Account, Config } from "../types.ts";
import { baseFromRow, collapseByBrand, loadLaneFiles } from "./common.ts";

export function sourceD2C(dir: string, cfg: Config): Account[] {
  const out: Account[] = [];
  for (const input of loadLaneFiles(dir, "apollo")) {
    for (const row of input.rows) {
      const a = baseFromRow(row, "D2C", cfg, input.fileCountry);
      const first = pick(row, "First Name");
      const email = pick(row, "Email");
      if (first || email) {
        a.contacts.push({
          firstName: first,
          lastName: pick(row, "Last Name"),
          title: pick(row, "Title"),
          email,
          phone: pick(row, "Mobile Phone", "Corporate Phone", "Phone"),
          linkedIn: pick(row, "Person Linkedin Url", "LinkedIn URL", "Contact LinkedIn"),
        });
      }
      if (!a.amazonPresence) a.notes.push("Amazon presence not checked yet");
      out.push(a);
    }
  }
  return collapseByBrand(out);
}
