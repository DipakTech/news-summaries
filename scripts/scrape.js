import { chromium } from "playwright-core";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import http from "http";
import https from "https";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const DATA_DIR = join(ROOT, "data");
mkdirSync(DATA_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Config (overridable via CLI args)
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
function getArg(name, def) {
  const i = args.indexOf(name);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}

const TARGET_URL = getArg("--url", "https://haatma.com/category/business");
const LOAD_MORE_CLICKS = parseInt(getArg("--pages", "5"), 10);
const MAX_ARTICLES = parseInt(getArg("--max", "150"), 10);
const HEADLESS = getArg("--headed", "false") !== "true";
const EXECUTABLE_PATH = process.env.PLAYWRIGHT_BROWSER_PATH || null;
const CATEGORY = getArg("--category", null) || inferCategory(TARGET_URL);
const OUT_FILE = getArg("--out", `${CATEGORY}.json`);

const LOG_PREFIX = "\n[haatma-scrape]";

// Derive category slug from the URL, e.g.
//   https://haatma.com/category/politics  ->  politics
//   https://haatma.com/category/business  ->  business
function inferCategory(url) {
  const m = String(url).match(/category\/([a-z0-9-]+)/i);
  return m ? m[1].toLowerCase() : "all";
}

// ---------------------------------------------------------------------------
// Resolve browser executable (bundled Playwright Chromium if present)
// ---------------------------------------------------------------------------
function findExecutable() {
  if (EXECUTABLE_PATH) return EXECUTABLE_PATH;
  const candidates = [
    join(process.env.USERPROFILE || "", "AppData", "Local", "ms-playwright", "chromium-1223", "chrome-win64", "chrome.exe"),
    join(process.env.USERPROFILE || "", "AppData", "Local", "ms-playwright", "chromium-1217", "chrome-win64", "chrome.exe"),
    join(process.env.USERPROFILE || "", "AppData", "Local", "ms-playwright", "chromium-1208", "chrome-win64", "chrome.exe"),
  ];
  for (const c of candidates) if (existsSync(c)) return c;
  return null;
}

// ---------------------------------------------------------------------------
// Simple HTTP fetch helper (Node) with retries
// ---------------------------------------------------------------------------
function httpGet(url, headers = {}, retries = 3) {
  return new Promise((resolve, reject) => {
    const attempt = (left) => {
      const lib = url.startsWith("https") ? https : http;
      const req = lib.get(
        url,
        {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            "Accept": "*/*",
            ...headers,
          },
        },
        (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            return httpGet(res.headers.location, headers, retries).then(resolve).catch(reject);
          }
          let data = "";
          res.on("data", (c) => (data += c));
          res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
        }
      );
      req.on("error", (e) => {
        if (left > 0) {
          setTimeout(() => attempt(left - 1), 1500);
        } else {
          reject(e);
        }
      });
    };
    attempt(retries);
  });
}

// ---------------------------------------------------------------------------
// Cloudflare workaround:
// The site serves the SPA HTML (not JS) for module-script requests from a
// browser, but serves real JS for plain fetches. We grab the bundle via a
// direct fetch and intercept the module route to inject it.
// ---------------------------------------------------------------------------
async function setupModuleInterception(page) {
  // read the page HTML to find the module script URL
  const html = await httpGet(TARGET_URL);
  const match = html.body.match(/<script[^>]*type="module"[^>]*src="([^"]+)"/);
  const rawSrc = match ? match[1] : "assets/index-BEX9S-QM.js";
  // Relative module paths are resolved against the site ORIGIN root,
  // not the current URL path (the app is built for root deployment).
  const srcUrl = rawSrc.startsWith("http")
    ? rawSrc
    : new URL(rawSrc.replace(/^\.?\//, "/"), new URL(TARGET_URL).origin).href;

  let js = await httpGet(srcUrl);
  if (!/javascript/.test(js.headers["content-type"] || "")) {
    for (let attempt = 1; attempt <= 4; attempt++) {
      console.log(LOG_PREFIX, `bundle fetch #${attempt} returned ${js.headers["content-type"]} - retrying in ${attempt * 2}s...`);
      await new Promise((r) => setTimeout(r, attempt * 2000));
      js = await httpGet(srcUrl, { "Accept": "application/javascript,*/*;q=0.8" });
      if (/javascript/.test(js.headers["content-type"] || "")) break;
    }
  }
  if (!/javascript/.test(js.headers["content-type"] || "")) {
    throw new Error("Failed to fetch JS bundle (got " + js.headers["content-type"] + ")");
  }

  // The browser resolves relative module paths against the CURRENT page path
  // (e.g. /category/assets/...), so intercept any path matching the bundle name
  const assetName = srcUrl.split("/").pop();
  await page.route(`**/${assetName}`, (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: js.body })
  );
  return srcUrl;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log(LOG_PREFIX, "launching browser...");
  const executablePath = findExecutable();
  if (!executablePath) {
    throw new Error(
      "No bundled Chromium found. Run `npx playwright install chromium` or set PLAYWRIGHT_BROWSER_PATH."
    );
  }
  console.log(LOG_PREFIX, "browser:", executablePath);

  const browser = await chromium.launch({ executablePath, headless: HEADLESS });
  const context = await browser.newContext();
  const page = await context.newPage();

  const allArticles = [];
  const seenIds = new Set();

  // Capture the JSON the app fetches from its backend API
  page.on("response", async (res) => {
    const url = res.url();
    if (url.includes("/api/news/")) {
      try {
        const json = await res.json();
        const list = json.newsArticles || [];
        for (const a of list) {
          if (!a || seenIds.has(a.id)) continue;
          seenIds.add(a.id);
          allArticles.push({
            id: a.id,
            title: a.title,
            content: a.content,
            highlight: a.highlight,
            url: a.url,
            imageUrl: a.imageUrl,
            source: a.source ? a.source.name : "",
            categories: a.categories || [],
            tags: a.tag || [],
            publishedAt: a.publishedAt,
          });
        }
        if (allArticles.length >= MAX_ARTICLES) {
          console.log(LOG_PREFIX, "reached max articles", MAX_ARTICLES);
        }
      } catch (_) {}
    }
  });

  console.log(LOG_PREFIX, "opening", TARGET_URL);
  const moduleSrc = await setupModuleInterception(page);
  console.log(LOG_PREFIX, "intercepted module:", moduleSrc);

  await page.goto(TARGET_URL, { waitUntil: "domcontentloaded", timeout: 60000 });

  // Wait for the app to actually render news cards (proves the API call
  // completed and the SPA booted), instead of relying on a fixed delay.
  try {
    await page.waitForSelector(".card-news", { timeout: 25000 });
  } catch {
    console.log(LOG_PREFIX, "warning: no .card-news rendered within 25s, continuing anyway");
  }
  await page.waitForTimeout(2000);

  let cards = await page.locator(".card-news").count();
  console.log(LOG_PREFIX, "initial cards:", cards, "| articles captured:", allArticles.length);

  // Click "Load More" repeatedly
  for (let i = 0; i < LOAD_MORE_CLICKS; i++) {
    if (allArticles.length >= MAX_ARTICLES) break;
    const btn = page.locator('button:has-text("थप समाचार"), button:has-text("Load More")');
    const n = await btn.count();
    if (n === 0) break;
    await btn.first().click();
    await page.waitForTimeout(4000);
    cards = await page.locator(".card-news").count();
    console.log(LOG_PREFIX, `after load-more #${i + 1}: cards=${cards} articles=${allArticles.length}`);
    if (cards === (await page.locator(".card-news").count())) {
      // attempt to detect stagnation: compare again after a beat
      await page.waitForTimeout(2000);
    }
  }

  const outPath = join(DATA_DIR, OUT_FILE);
  await browser.close();

  // Never overwrite a good dataset with an empty scrape (slow page / boot failure)
  if (allArticles.length === 0) {
    throw new Error(`No articles captured for ${TARGET_URL} - keeping existing ${outPath}`);
  }

  // Sort newest first
  allArticles.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));

  writeFileSync(outPath, JSON.stringify({ scrapedAt: new Date().toISOString(), url: TARGET_URL, articles: allArticles }, null, 2));
  console.log(LOG_PREFIX, `DONE: ${allArticles.length} articles -> ${outPath}`);
}

main().catch((e) => {
  console.error(LOG_PREFIX, "ERROR:", e.message);
  process.exit(1);
});
