import { readFileSync, writeFileSync, existsSync } from "node:fs";

/** RFC 4180 CSV parser: quoted fields, escaped quotes, newlines inside quotes, BOM. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  if (rows.length === 0) return [];
  const header = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => {
    const o: Record<string, string> = {};
    header.forEach((h, i) => { o[h] = (r[i] ?? "").trim(); });
    return o;
  });
}

export function readCsv(path: string): Record<string, string>[] {
  if (!existsSync(path)) return [];
  return parseCsv(readFileSync(path, "utf8"));
}

function esc(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: (string | number)[][]): string {
  return [header, ...rows].map((r) => r.map(esc).join(",")).join("\n") + "\n";
}

export function writeCsv(path: string, header: string[], rows: (string | number)[][]): void {
  writeFileSync(path, toCsv(header, rows));
}

/** Case/space-insensitive column lookup, trying several header aliases. */
export function pick(row: Record<string, string>, ...names: string[]): string {
  const keys = Object.keys(row);
  for (const n of names) {
    const want = n.toLowerCase().replace(/[^a-z0-9+#]/g, "");
    const k = keys.find((key) => key.toLowerCase().replace(/[^a-z0-9+#]/g, "") === want);
    if (k && row[k] !== undefined && row[k] !== "") return row[k];
  }
  return "";
}
