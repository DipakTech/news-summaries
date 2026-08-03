# Haatma Daily

Generate a clean, offline HTML news page **for each day** and **each category**
(business, politics, sports, world, ...) from
[haatma.com](https://haatma.com/category/business) using a Playwright browser agent.

## Why a browser agent?

Haatma is a React single-page app that loads its news via a backend API and
renders articles client-side. A plain HTTP scraper would get only an empty
shell. This project drives a real headless Chromium browser through the page
(clicking "Load More" to paginate) while capturing the news JSON the app
fetches.

The site also has a Cloudflare quirk: it serves its JS bundle with a
`text/html` content-type to module-script requests, so the app never boots.
The scraper works around this by fetching the bundle via a plain request and
injecting it through a Playwright route interception.

## Requirements

- Node.js 18+
- A Chromium browser. Either:
  - Run `npx playwright install chromium`, or
  - Set `PLAYWRIGHT_BROWSER_PATH` to an existing Chrome/Chromium executable.

## Install

```bash
npm install
```

## Scrape every category at once

```bash
# business + politics + sports + world, sequential
npm run start:all

# Custom depth for the batch
npm run start:all -- --pages 10 --max 200
```

`scripts/run-all.js` iterates `["business", "politics", "sports", "world"]`, scrapes
each into `data/<category>.json`, generates its pages, and refreshes the root
`output/index.html` hub. If one category fails (e.g. 0 articles captured) it is
skipped and the batch continues, so a slow category never wipes out the others.

# Usage

```bash
# Full pipeline for the default category (business): scrape + generate
npm start

# Pick a category by slug: business, politics, sports, world, ...
npm start -- --category politics
npm start -- --category sports --pages 10 --max 200
```

Scraping multiple categories produces one data file and one `output/<category>/`
folder per category. The root `output/index.html` lists every category.

### Step by step

```bash
npm run scrape       # -> data/business.json (default category)
npm run generate     # -> output/business/*.html
```

Open `output/index.html` to browse all categories, or
`output/<category>/index.html` for a specific one.

### Category mapping

`--category` is just a shorthand for `--url https://haatma.com/category/<slug>`, so
any Haatma category works:

| Category            | Command                                      |
| ------------------- | -------------------------------------------- |
| Business (default)  | `npm start`                                  |
| Politics            | `npm start -- --category politics`           |
| Sports              | `npm start -- --category sports`             |
| World               | `npm start -- --category world`              |
| Any custom URL      | `npm start -- --url https://haatma.com/...`  |

### Options

Both scripts accept the same CLI flags:

| Flag            | Default                              | Description                          |
| --------------- | ------------------------------------ | ------------------------------------ |
| `--category`    | `business`                           | Category slug, e.g. politics/sports/world |
| `--url`         | `https://haatma.com/category/business` | Page to scrape (overrides category) |
| `--pages`       | `5`                                  | Number of "Load More" clicks         |
| `--max`         | `150`                                | Max articles to keep                 |
| `--headed`      | `false`                              | Run browser with a visible window    |
| `--out`         | `<category>.json`                    | Data filename in `data/`             |
| `--in`          | `<category>.json`                    | Data filename to read (generate)     |
| `--date`        | *(all)*                              | Generate only this day, `YYYY-MM-DD` |
| `--title`       | `HAATMA <Category> News`             | Page title prefix                    |

Examples:

```bash
# Scrape politics with 15 pages (150 articles) and generate everything
npm start -- --category politics --pages 15 --max 150

# Regenerate only today's sports page from existing data
node scripts/generate.js --category sports --date 2026-08-03

# Scrape with a visible browser window
node scripts/scrape.js --category world --headed true
```

## Output

```
haatma-daily/
├── scripts/
│   ├── run-all.js     # batch: all categories (business/politics/sports/world)
│   ├── run.js         # orchestrator (scrape + generate), takes --category
│   ├── scrape.js      # browser-agent scraper
│   └── generate.js    # daily HTML generator
├── data/
│   ├── business.json  # raw articles per category (id, title, content, url, image, source, publishedAt)
│   ├── politics.json
│   └── ...
├── output/
│   ├── index.html     # hub page listing all categories
│   ├── business/
│   │   ├── index.html # that category's list of days
│   │   └── YYYY-MM-DD.html
│   └── politics/...
└── package.json
```

Each daily page shows cards with image, source, category, publish time, title,
excerpt, and a link to the original article. Pages are grouped by the article's
`publishedAt` date.
