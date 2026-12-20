/**
 * Chromium driver: the local stand-in for "Claude in Chrome".
 * Uses Playwright (playwright-core) to run a real Chromium-family browser:
 *   ZT_CHROMIUM_PATH     path to chrome.exe / msedge.exe / chromium (optional)
 *   ZT_CHROMIUM_CHANNEL  chromium | chrome | msedge (optional)
 *   otherwise it tries Playwright's Chromium, then installed Chrome, then Edge (always on Windows).
 * One tab at a time, with a pause between Maps actions. Images, fonts and media are not downloaded.
 * Human checks (Google "/sorry/", captcha, Cloudflare) are never solved or bypassed.
 */
import { createRequire } from "node:module";
import type { BrowserSource, Config, FetchFn, PageGetter, PageResult, RawReview } from "./types.ts";
import { MapsBlockedError } from "./types.ts";
import { READ_CARDS, READ_PLACE, READ_REVIEWS, SCROLL_PANE, BLOCKED, EXPAND_MORE, relativeDate, type MapsCard, type MapsPlace } from "./sources/maps.ts";
import { daysBetween } from "./normalize.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BROWSER_DEFAULTS = { pauseMs: 1500, maxResultsPerSearch: 60, maxReviews: 40, navTimeoutMs: 25_000 };

function loadPlaywright(): any {
  const req = createRequire(import.meta.url);
  for (const name of ["playwright-core", "playwright"]) {
    try { return req(name); } catch { /* try next */ }
  }
  throw new Error("Playwright is not installed. In the zt-lead-bot folder run: npm install");
}

export async function launchChromium(env: Record<string, string | undefined>, headed: boolean): Promise<any> {
  const { chromium } = loadPlaywright();
  const base = { headless: !headed };
  const attempts: [string, object][] = [];
  if (env.ZT_CHROMIUM_PATH) attempts.push([env.ZT_CHROMIUM_PATH, { ...base, executablePath: env.ZT_CHROMIUM_PATH }]);
  else if (env.ZT_CHROMIUM_CHANNEL) attempts.push([env.ZT_CHROMIUM_CHANNEL, { ...base, channel: env.ZT_CHROMIUM_CHANNEL }]);
  else attempts.push(["Playwright Chromium", base], ["Chrome", { ...base, channel: "chrome" }], ["Edge", { ...base, channel: "msedge" }]);
  const errors: string[] = [];
  for (const [name, opts] of attempts) {
    try { return await chromium.launch(opts); } catch (e) { errors.push(`${name}: ${String((e as Error).message).split("\n")[0]}`); }
  }
  throw new Error(`Could not start a Chromium browser.\n  ${errors.join("\n  ")}\n` +
    "Install Chrome or Edge, or run: npx playwright install chromium. Or set ZT_CHROMIUM_PATH in .env.");
}

export interface ChromiumOptions { headed?: boolean; mapsBase?: string; log?: (m: string) => void }

export async function openChromium(cfg: Config, env: Record<string, string | undefined>, o: ChromiumOptions = {}): Promise<BrowserSource> {
  const b = { ...BROWSER_DEFAULTS, ...(cfg.browser ?? {}) };
  const mapsBase = o.mapsBase ?? "https://www.google.com/maps";
  const browser = await launchChromium(env, Boolean(o.headed));
  const context = await browser.newContext({ locale: "en-US", viewport: { width: 1280, height: 900 } });
  context.setDefaultNavigationTimeout(b.navTimeoutMs);
  await context.route("**/*", (route: any) =>
    ["image", "media", "font"].includes(route.request().resourceType()) ? route.abort() : route.continue());
  const maps = await context.newPage();

  async function consent(page: any): Promise<void> {
    if (!/consent\./.test(page.url())) return;
    const btn = page.getByRole("button", { name: /reject all|accept all/i }).first();
    if (await btn.count()) { await btn.click(); await page.waitForLoadState("domcontentloaded"); }
  }
  async function guard(page: any): Promise<void> {
    if (BLOCKED(page.url(), await page.content())) throw new MapsBlockedError("Google Maps showed a human check");
  }
  async function openMaps(url: string): Promise<void> {
    await maps.goto(url, { waitUntil: "domcontentloaded" });
    await consent(maps);
    await guard(maps);
  }
  const withHl = (url: string) => url + (url.includes("?") ? "&" : "?") + "hl=en";

  const search = async (term: string, city: string, state: string): Promise<MapsCard[]> => {
    await sleep(b.pauseMs);
    await openMaps(withHl(`${mapsBase}/search/${encodeURIComponent(`${term} in ${city}, ${state}`)}`));
    const first = await Promise.race([
      maps.waitForSelector('div[role="feed"]', { timeout: 12_000 }).then(() => "feed"),
      maps.waitForSelector("h1", { timeout: 12_000 }).then(() => "place"),
    ]).catch(() => "none");
    if (first === "place" && !(await maps.$('div[role="feed"]'))) {
      // Google jumped straight to a single business.
      const p: MapsPlace = await maps.evaluate(READ_PLACE);
      return p.name ? [{ name: p.name, url: p.url, website: p.website, reviewCount: p.reviewCount, category: p.category, phone: p.phone }] : [];
    }
    if (first === "none") { await guard(maps); return []; }
    let cards: MapsCard[] = [];
    let stable = 0;
    while (cards.length < b.maxResultsPerSearch && stable < 3) {
      const end = await maps.evaluate(SCROLL_PANE('div[role="feed"] a[href*="/maps/place/"]'));
      await sleep(1200);
      const now: MapsCard[] = await maps.evaluate(READ_CARDS);
      stable = now.length === cards.length ? stable + 1 : 0;
      cards = now;
      if (end) break;
    }
    return cards.slice(0, b.maxResultsPerSearch);
  };

  const place = async (url: string): Promise<MapsPlace | null> => {
    await sleep(b.pauseMs);
    await openMaps(withHl(url));
    await maps.waitForSelector("h1", { timeout: 12_000 }).catch(() => null);
    await maps.waitForSelector('button[data-item-id="address"]', { timeout: 4_000 }).catch(() => null);
    const p: MapsPlace = await maps.evaluate(READ_PLACE);
    return p.name ? p : null;
  };

  const reviews = async (url: string): Promise<RawReview[]> => {
    await sleep(b.pauseMs);
    await openMaps(withHl(url));
    const tab = maps.locator('button[role="tab"][aria-label^="Reviews"], button[role="tab"]:has-text("Reviews")').first();
    if (!(await tab.count())) return [];
    await tab.click();
    await maps.waitForSelector("div[data-review-id]", { timeout: 8_000 }).catch(() => null);
    const sort = maps.locator('button[aria-label*="Sort reviews" i], button[data-value="Sort"]').first();
    if (await sort.count()) {
      await sort.click();
      const newest = maps.locator('[role="menuitemradio"]:has-text("Newest")').first();
      await newest.waitFor({ timeout: 4_000 }).catch(() => null);
      if (await newest.count()) { await newest.click(); await sleep(1500); }
    }
    let got: RawReview[] = [];
    let stable = 0;
    while (got.length < b.maxReviews && stable < 3) {
      const now: RawReview[] = await maps.evaluate(READ_REVIEWS);
      stable = now.length === got.length ? stable + 1 : 0;
      got = now;
      // Stop once the oldest loaded review is past the intent window: older ones can't count.
      const oldest = relativeDate(got[got.length - 1]?.date ?? "", new Date());
      if (oldest && daysBetween(new Date(), new Date(oldest)) > cfg.intentWindowDays) break;
      await maps.evaluate(SCROLL_PANE("div[data-review-id]"));
      await sleep(1000);
    }
    // Full texts, so billing mentions and signed owner replies aren't cut off at "More".
    if (await maps.evaluate(EXPAND_MORE)) { await sleep(400); got = await maps.evaluate(READ_REVIEWS); }
    return got.slice(0, b.maxReviews);
  };

  const renderGet = Object.assign(async (url: string): Promise<PageResult | null> => {
    const page = await context.newPage();
    const requests: string[] = [];
    page.on("request", (r: any) => requests.push(r.url()));
    try {
      const resp = await page.goto(url, { waitUntil: "domcontentloaded" });
      if (!resp || resp.status() >= 400) return null;
      await page.waitForLoadState("networkidle", { timeout: 6_000 }).catch(() => null);
      const html: string = await page.content();
      if (/cf-challenge|captcha|attention required|verify you are human/i.test(html.slice(0, 8000))) return null;
      const frames = page.frames().map((f: any) => f.url()).filter((u: string) => /^https?:/.test(u));
      return { html, finalUrl: page.url(), requests: [...new Set([...requests, ...frames])] };
    } catch {
      return null;
    } finally {
      await page.close().catch(() => null);
    }
  }, { label: "chromium render" as const }) as PageGetter;

  /** GET through the browser (for BBB). Anything else falls back to the browser's request client. */
  const fetch: FetchFn = async (url, init) => {
    if (init?.method && init.method !== "GET") {
      const r = await context.request.fetch(url, { method: init.method, headers: init.headers, data: init.body });
      const text = await r.text();
      return { ok: r.ok(), status: r.status(), url: r.url(), text: async () => text, json: async () => JSON.parse(text) };
    }
    const page = await context.newPage();
    try {
      const resp = await page.goto(url, { waitUntil: "domcontentloaded" });
      const text = resp ? (await resp.body()).toString("utf8") : "";
      const status = resp?.status() ?? 0;
      const blocked = /cf-challenge|attention required|verify you are human/i.test(text.slice(0, 8000));
      return { ok: status > 0 && status < 400 && !blocked, status: blocked ? 403 : status, url: page.url(), text: async () => text, json: async () => JSON.parse(text) };
    } catch (e) {
      return { ok: false, status: 0, url, text: async () => String(e), json: async () => ({}) };
    } finally {
      await page.close().catch(() => null);
    }
  };

  return { search, place, reviews, renderGet, fetch, close: async () => { await browser.close().catch(() => null); } };
}
