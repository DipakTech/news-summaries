import { spawnSync } from "child_process";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCRIPTS = join(__dirname);

const args = process.argv.slice(2);
function getArg(name, def) {
  const i = args.indexOf(name);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}

const category = getArg("--category", null) || "business";
const url = getArg("--url", `https://haatma.com/category/${category}`);

console.log(`=== HAATMA DAILY: ${category} ===`);
console.log(`1/2 scraping ${url} ...`);
const scrape = spawnSync(process.execPath, [join(SCRIPTS, "scrape.js"), "--url", url, "--category", category, ...args], {
  stdio: "inherit",
});
if (scrape.status !== 0) process.exit(scrape.status || 1);

console.log("\n2/2 generating daily HTML pages...");
const gen = spawnSync(process.execPath, [join(SCRIPTS, "generate.js"), "--in", `${category}.json`, "--category", category, ...args], {
  stdio: "inherit",
});
if (gen.status !== 0) process.exit(gen.status || 1);

console.log(`\nDone. Open output/index.html or output/${category}/index.html to browse daily pages.`);
