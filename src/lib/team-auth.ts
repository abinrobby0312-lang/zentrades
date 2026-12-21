/**
 * Who may open the Lead Bot pages. Runs in the middleware (edge) and on the server, so it only uses Web Crypto.
 *
 * Sign in with Google (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and ALLOWED_EMAIL_DOMAINS or ALLOWED_EMAILS): the cookie
 * is "g1.<email>.<expiry>.<signature>", signed with TEAM_UPLOAD_KEY. The email is re-checked against the allow-list on
 * every request, so removing a domain or address signs those people out. Until Google is set up, nobody gets in.
 */
export const TEAM_COOKIE = "zt_team";
export const SESSION_DAYS = 30;

const env = (k: string) => (typeof process !== "undefined" ? process.env[k] : undefined) ?? "";
const list = (k: string) => env(k).split(",").map((s) => s.trim().toLowerCase().replace(/^@/, "")).filter(Boolean);

export function allowedEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  const domain = e.split("@")[1] ?? "";
  return Boolean(domain) && (list("ALLOWED_EMAILS").includes(e) || list("ALLOWED_EMAIL_DOMAINS").includes(domain));
}

/** Google sign-in is set up and an allow-list exists. */
export const googleLoginReady = () =>
  Boolean(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET") && env("TEAM_UPLOAD_KEY") && (list("ALLOWED_EMAIL_DOMAINS").length || list("ALLOWED_EMAILS").length));

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const b64u = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

async function hmac(msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env("TEAM_UPLOAD_KEY")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg)));
}

function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function googleCookieValue(email: string, now = Date.now()): Promise<string> {
  const exp = Math.floor(now / 1000) + SESSION_DAYS * 86400;
  const e = b64u(email.trim().toLowerCase());
  return `g1.${e}.${exp}.${await hmac(`zt-team-google:${e}:${exp}`)}`;
}

/** The signed-in teammate's email, or null. */
export async function whoIs(cookie: string | undefined, now = Date.now()): Promise<string | null> {
  if (!cookie || !googleLoginReady()) return null;
  const [v, e, exp, sig] = cookie.split(".");
  if (v !== "g1" || !e || !exp || !sig || Number(exp) * 1000 < now) return null;
  if (!sameString(sig, await hmac(`zt-team-google:${e}:${exp}`))) return null;
  let email = "";
  try { email = unb64u(e); } catch { return null; }
  return allowedEmail(email) ? email : null;
}
