export function normDomain(url: string): string {
  if (!url) return "";
  let d = url.trim().toLowerCase();
  if (d.includes("@") && !d.includes("/")) d = d.split("@").pop() ?? "";
  d = d.replace(/^[a-z]+:\/\//, "").replace(/^www\./, "");
  return d.split(/[/?#:]/)[0].replace(/\.$/, "");
}

export function digits(phone: string): string {
  let d = (phone ?? "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  return d.length === 10 ? d : "";
}

/** The three formats HubSpot phone matching needs (skill step 5b). */
export function phoneFormats(phone: string): string[] {
  const d = digits(phone);
  if (!d) return [];
  return [`(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`, `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`, `+1${d}`];
}

export const fmtPhone = (p: string): string => phoneFormats(p)[0] ?? "";

const CA = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"];
export const isCanada = (st: string) => CA.includes(st);

/** Primary time zone per state/province (split states use their majority zone — confirm on call). */
const TZ: Record<string, string> = {
  CT: "EST", DE: "EST", DC: "EST", FL: "EST", GA: "EST", IN: "EST", KY: "EST", ME: "EST", MD: "EST", MA: "EST", MI: "EST",
  NH: "EST", NJ: "EST", NY: "EST", NC: "EST", OH: "EST", PA: "EST", RI: "EST", SC: "EST", VT: "EST", VA: "EST", WV: "EST",
  ON: "EST", TN: "CST", AL: "CST", AR: "CST", IL: "CST", IA: "CST", KS: "CST", LA: "CST", MN: "CST", MS: "CST", MO: "CST",
  NE: "CST", ND: "CST", OK: "CST", SD: "CST", TX: "CST", WI: "CST", MB: "CST", SK: "CST", AZ: "MST", CO: "MST", ID: "MST",
  MT: "MST", NM: "MST", UT: "MST", WY: "MST", AB: "MST", NT: "MST", CA: "PST", NV: "PST", OR: "PST", WA: "PST", BC: "PST",
  YT: "PST", AK: "AKST", HI: "HST", NB: "AST", NS: "AST", PE: "AST", NL: "NST", NU: "EST",
};
export const timeZoneOf = (st: string) => TZ[st] ?? "";

const IST: Record<string, string> = {
  NST: "4:30PM-12:30AM", AST: "5PM-1AM", EST: "6PM-2AM", CST: "7PM-3AM", MST: "8PM-4AM",
  PST: "9PM-5AM", AKST: "10PM-6AM", HST: "11PM-7AM",
};
export const istBlock = (tz: string) => (IST[tz] ? `${tz} ${IST[tz]}` : "");

export function daysBetween(a: Date, b: Date): number {
  return Math.floor((a.getTime() - b.getTime()) / 86_400_000);
}

export const has = (text: string, words: string[]) => {
  const t = text.toLowerCase();
  return words.filter((w) => t.includes(w.toLowerCase()));
};
