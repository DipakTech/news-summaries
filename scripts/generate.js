import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const DATA_DIR = join(ROOT, "data");
mkdirSync(DATA_DIR, { recursive: true });

const args = process.argv.slice(2);
function getArg(name, def) {
  const i = args.indexOf(name);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}

const IN_FILE = getArg("--in", "business.json");
const ONLY_DATE = getArg("--date", null); // e.g. 2026-08-03
const CATEGORY = getArg("--category", null) || IN_FILE.replace(/\.json$/, "");
const TITLE = getArg("--title", "HAATMA " + (CATEGORY === "all" ? "News" : CATEGORY.charAt(0).toUpperCase() + CATEGORY.slice(1)) + " News");
const OUT_DIR = join(ROOT, "output", CATEGORY);
mkdirSync(OUT_DIR, { recursive: true });

// ---------------------------------------------------------------------------
const LOG = (m) => console.log("[haatma-generate]", m);

function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return d.toLocaleDateString("en-GB", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function dateKey(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "unknown";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---------------------------------------------------------------------------
const dataPath = join(DATA_DIR, IN_FILE);
if (!existsSync(dataPath)) {
  console.error(LOG, "data file not found:", dataPath, "- run `node scripts/scrape.js` first");
  process.exit(1);
}
const data = JSON.parse(readFileSync(dataPath, "utf8"));
const articles = data.articles || [];

// group by day
const byDay = {};
for (const a of articles) {
  const key = dateKey(a.publishedAt);
  if (!byDay[key]) byDay[key] = [];
  byDay[key].push(a);
}

const days = Object.keys(byDay).sort().reverse();

// ---------------------------------------------------------------------------
function articleCard(a) {
  const img = a.imageUrl
    ? `<div class="thumb"><img loading="lazy" src="${esc(a.imageUrl)}" alt="" onerror="this.style.display='none'"></div>`
    : `<div class="thumb thumb-fallback">${esc((a.source || "?").charAt(0))}</div>`;
  const cats = (a.categories || []).slice(0, 3).map((c) => `<span class="cat">${esc(c)}</span>`).join("");
  const content = a.content || a.highlight || "";
  const link = a.url
    ? `<a class="read" href="${esc(a.url)}" target="_blank" rel="noopener">Read full story &rarr;</a>`
    : "";
  const time = a.publishedAt
    ? new Date(a.publishedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
    : "";
  return `
  <article class="card">
    ${img}
    <div class="card-body">
      <div class="meta">
        <span class="source">${esc(a.source || "Haatma")}</span>
        <span class="time">${esc(time)}</span>
        ${cats}
      </div>
      <h2 class="title">${esc(a.title)}</h2>
      <p class="desc">${esc(content)}</p>
      ${link}
    </div>
  </article>`;
}

const STYLE = `
  :root { --bg:#0b1220; --panel:#111b2e; --border:#1f2c44; --text:#e6edf7; --muted:#8fa3bd; --accent:#4ade80; --accent2:#22d3ee; }
  * { margin:0; padding:0; box-sizing:border-box; }
  body { background:var(--bg); color:var(--text); font-family:'Segoe UI', system-ui, -apple-system, sans-serif; line-height:1.6; }
  header { background:linear-gradient(160deg,#13203a,#0b1220); border-bottom:1px solid var(--border); padding:36px 20px 24px; text-align:center; }
  header h1 { font-size:30px; letter-spacing:3px; font-weight:800; color:var(--accent); }
  header p { color:var(--muted); margin-top:6px; font-size:14px; }
  header a { color:var(--accent2); text-decoration:none; }
  main { max-width:960px; margin:0 auto; padding:28px 16px 70px; }
  .day-head { display:flex; align-items:center; gap:14px; margin:34px 0 16px; }
  .day-head h2 { font-size:22px; font-weight:700; }
  .day-head .count { background:rgba(74,222,128,.12); color:var(--accent); font-size:13px; padding:3px 12px; border-radius:999px; border:1px solid rgba(74,222,128,.3); }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:18px; }
  .card { background:var(--panel); border:1px solid var(--border); border-radius:14px; overflow:hidden; display:flex; flex-direction:column; transition:transform .15s ease,border-color .15s ease; }
  .card:hover { transform:translateY(-3px); border-color:rgba(74,222,128,.4); }
  .thumb { height:150px; background:#0d1729; overflow:hidden; }
  .thumb img { width:100%; height:100%; object-fit:cover; }
  .thumb-fallback { display:flex; align-items:center; justify-content:center; font-size:44px; font-weight:800; color:var(--accent2); background:linear-gradient(135deg,#0f2036,#0d1729); }
  .card-body { padding:16px 18px 18px; display:flex; flex-direction:column; flex:1; }
  .meta { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-bottom:10px; }
  .source { font-size:12px; font-weight:700; letter-spacing:.5px; text-transform:uppercase; color:var(--accent2); }
  .time { font-size:12px; color:var(--muted); }
  .cat { font-size:11px; color:var(--accent); background:rgba(74,222,128,.1); border:1px solid rgba(74,222,128,.25); padding:1px 8px; border-radius:999px; }
  .title { font-size:17px; font-weight:700; line-height:1.4; margin-bottom:8px; }
  .desc { font-size:14px; color:var(--muted); flex:1; display:-webkit-box; -webkit-line-clamp:4; -webkit-box-orient:vertical; overflow:hidden; }
  .read { margin-top:12px; font-size:13px; font-weight:600; color:var(--accent); text-decoration:none; }
  .read:hover { text-decoration:underline; }
  footer { text-align:center; color:#5b6b82; font-size:13px; padding:24px; border-top:1px solid var(--border); }
  .nav { display:flex; gap:10px; justify-content:center; margin-top:14px; flex-wrap:wrap; }
  .nav a { color:var(--accent2); font-size:13px; text-decoration:none; border:1px solid var(--border); padding:4px 12px; border-radius:8px; }
  .nav a:hover { border-color:var(--accent2); }
`;

function pageShell({ title, subtitle, body, nav }) {
  return `<!DOCTYPE html>
<html lang="ne">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <style>${STYLE}</style>
</head>
<body>
  <header>
    <h1>${esc(title)}</h1>
    <p>${esc(subtitle)}</p>
    ${nav ? `<div class="nav">${nav}</div>` : ""}
  </header>
  <main>${body}</main>
  <footer>Generated by Haatma Daily &middot; Data from Haatma (haatma.com) &middot; All rights belong to original publishers</footer>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Build index page (list of days)
// ---------------------------------------------------------------------------
const dayLinks = days.map((d) => {
  const n = byDay[d].length;
  return `<article class="card">
    <div class="card-body">
      <div class="meta"><span class="source">${esc(d)}</span><span class="cat">${n} stories</span></div>
      <h2 class="title">${esc(fmtDate(d + "T12:00:00"))}</h2>
      <p class="desc">${esc(TITLE)} digest for this day.</p>
      <a class="read" href="${d}.html">Open &rarr;</a>
    </div>
  </article>`;
});

const indexBody = `
  <h2 style="margin-bottom:16px">Daily pages</h2>
  <div class="grid">${dayLinks.join("")}</div>`;

writeFileSync(
  join(OUT_DIR, "index.html"),
  pageShell({
    title: TITLE + " \u2014 Daily Pages",
    subtitle: `${data.scrapedAt ? new Date(data.scrapedAt).toLocaleString("en-GB") : ""} &middot; ${articles.length} articles across ${days.length} days`,
    body: indexBody,
  })
);
LOG("index.html written (" + days.length + " day(s))");

// ---------------------------------------------------------------------------
// Build per-day pages
// ---------------------------------------------------------------------------
let count = 0;
for (const day of days) {
  if (ONLY_DATE && day !== ONLY_DATE) continue;
  const list = byDay[day];
  const otherDays = days.filter((d) => d !== day).slice(0, 12);
  const nav = `<a href="index.html">All days</a>` + otherDays.map((d) => `<a href="${d}.html">${d}</a>`).join("");
  const body = `
    <div class="day-head"><h2>${esc(fmtDate(day + "T12:00:00"))}</h2><span class="count">${list.length} stories</span></div>
    <div class="grid">${list.map(articleCard).join("")}</div>`;
  writeFileSync(
    join(OUT_DIR, day + ".html"),
    pageShell({
      title: `${TITLE} \u00b7 ${day}`,
      subtitle: `${esc(TITLE)} for ${esc(fmtDate(day + "T12:00:00"))}`,
      body,
      nav,
    })
  );
  count++;
  LOG(day + ".html (" + list.length + " stories)");
}

LOG(`DONE: ${count} daily page(s) written to output/`);

// ---------------------------------------------------------------------------
// Build a root index.html linking every category folder
// ---------------------------------------------------------------------------
const ROOT_OUT = join(ROOT, "output");
const categoryFolders = readdirSync(ROOT_OUT)
  .filter((f) => {
    try {
      return f !== "index.html" && existsSync(join(ROOT_OUT, f)) && !existsSync(join(ROOT_OUT, f + ".html")) && existsSync(join(ROOT_OUT, f, "index.html"));
    } catch {
      return false;
    }
  })
  .sort();

if (categoryFolders.length > 0) {
  const catCards = categoryFolders
    .map((c) => {
      const idx = readFileSync(join(ROOT_OUT, c, "index.html"), "utf8");
      const m = idx.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
      const label = m ? m[1].replace(/<[^>]+>/g, "").trim() : c;
      const countM = idx.match(/(\d+) articles across (\d+) day/);
      return `<article class="card">
        <div class="card-body">
          <div class="meta"><span class="source">${esc(c)}</span></div>
          <h2 class="title">${esc(label)}</h2>
          <p class="desc">${countM ? esc(countM[1] + " articles across " + countM[2] + " days") : "Category news pages"}</p>
          <a class="read" href="${esc(c)}/index.html">Open &rarr;</a>
        </div>
      </article>`;
    })
    .join("");
  writeFileSync(
    join(ROOT_OUT, "index.html"),
    pageShell({
      title: "HAATMA Daily \u2014 All Categories",
      subtitle: "Generated daily news pages grouped by category",
      body: `<h2 style="margin-bottom:16px">Categories</h2><div class="grid">${catCards}</div>`,
    })
  );
  LOG("root index.html written for " + categoryFolders.length + " categor(ies)");
}
