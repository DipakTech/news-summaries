import { spawnSync } from "child_process";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCRIPTS = join(__dirname);

const CATEGORIES = ["business", "politics", "sports", "world"];

const args = process.argv.slice(2);
function getArg(name, def) {
  const i = args.indexOf(name);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}

function getFlag(name) {
  return args.includes(name);
}

const pages = getArg("--pages", "5");
const max = getArg("--max", "150");

console.log(`=== HAATMA DAILY: ALL CATEGORIES ===`);
console.log(`categories: ${CATEGORIES.join(", ")}`);
console.log(`pages: ${pages}, max per category: ${max}`);

for (const category of CATEGORIES) {
  console.log(`\n========================================`);
  console.log(`[${category}] scraping...`);
  let scrape = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    scrape = spawnSync(
      process.execPath,
      [join(SCRIPTS, "scrape.js"), "--url", `https://haatma.com/category/${category}`, "--category", category, "--pages", pages, "--max", max],
      { stdio: "inherit" }
    );
    if (scrape.status === 0) break;
    console.error(`[${category}] scrape attempt ${attempt}/3 FAILED, retrying...`);
    await new Promise((r) => setTimeout(r, 5000));
  }
  if (!scrape || scrape.status !== 0) {
    console.error(`[${category}] giving up, skipping generate`);
    continue;
  }

  console.log(`[${category}] generating...`);
  const gen = spawnSync(
    process.execPath,
    [join(SCRIPTS, "generate.js"), "--in", `${category}.json`, "--category", category],
    { stdio: "inherit" }
  );
  if (gen.status !== 0) {
    console.error(`[${category}] generate FAILED`);
    continue;
  }
}

console.log(`\n=== ALL DONE ===`);
console.log(`Open output/index.html to browse all categories.`);
