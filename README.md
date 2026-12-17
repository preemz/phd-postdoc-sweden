# PhD & Postdoc Sweden

A public board of every open **PhD (doctoral)** and **postdoc** vacancy at Sweden's major universities, in one list sorted by closing date. Every listing links straight to the university's official posting — the board never collects applications and never charges a fee.

**Live: https://studysweden.pages.dev**

## What it does

- Aggregates official Swedish university vacancy pages daily and keeps only PhD/doctoral and postdoc roles.
- Search and filter by position type, field, university and city; lists are sorted by deadline with urgency badges ("Closes today", "3 days left").
- Each listing has a detail page with deadline, department, city, reference number where the university publishes one, and a link to the official application page.
- Visitors can star positions into a shortlist stored on their own device — no accounts, no tracking. Optional storage only after cookie consent.
- `/alerts` saves email-alert preferences (email sending is not wired up yet; the page says so).

## Stack

- **Cloudflare Workers + D1**, server-rendered HTML, zero runtime dependencies (`src/index.js`).
- **Cloudflare Pages** (`studysweden` project) as the public host: `public/_worker.js` forwards every request to the Worker (Pages cannot run cron triggers or D1, so the Worker owns the app and its daily ingest).
- Daily cron (`0 5 * * *`) re-ingests the official vacancy lists (`scheduled()` → `src/ingest.js`).

## Sources

14 official vacancy lists, all server-rendered pages or public JSON, no API keys:

| System | Universities |
| --- | --- |
| Varbi portals | Uppsala, Stockholm, Umeå, Karolinska Institutet, Lund, Karlstad, Mid Sweden, University West |
| KTH vacancy table | KTH Royal Institute of Technology |
| ReachMee list page | University of Gothenburg, Chalmers |
| ReachMee cards | Malmö University |
| Public JSON listings API | Linköping University |
| Custom cards | Örebro University |

Only titles matching PhD/doctoral/doktorand or postdoc/postdoktor are kept — professors, lecturers, technicians and admin roles are dropped at ingest. Rows past their deadline are deleted on every run and never shown.

Ingest is per-source isolated: one failing source neither aborts the refresh nor prunes its existing rows, and a source that parses to zero open rows is treated as "markup changed" and skipped rather than wiping that university. Withdrawn postings are pruned per source on each successful run. Deadlines come only from the deadline cell/label, never a row-wide first-date fallback. "Today" is the Europe/Stockholm calendar date.

## SEO / AEO

- Canonical URLs on `studysweden.pages.dev`, OpenGraph/Twitter tags, indexable robots meta (noindex on 404s).
- JSON-LD: `WebSite` (with SearchAction) + `ItemList` on the board, `JobPosting` + `BreadcrumbList` on every job page, `FAQPage` on `/about` backed by a visible FAQ.
- Dynamic `/sitemap.xml` (every open job + static pages), `/robots.txt`, `/llms.txt` and `/llms-full.txt` for AI answer engines, and an IndexNow key endpoint with `scripts/indexnow.mjs` to submit URLs to Bing/Yandex/Naver/Seznam.

## Routes

| Route | What |
| --- | --- |
| `/` | Board: filters, sorted by deadline |
| `/job/<slug>` | Listing detail + similar roles |
| `/universities` | Coverage per university |
| `/about` | How Swedish PhD/postdoc hiring works + FAQ |
| `/alerts` | Save alert preferences (GET form, POST submit) |
| `/api/jobs` | JSON list, same filters as the board (`?type=phd&field=Chemistry&q=…`) |
| `/api/refresh` | `POST` with `x-refresh-token` runs ingest on demand (401 without, 503 if secret unset) |
| `/health` | `{ok, open_positions}` |
| `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/llms-full.txt` | SEO/AEO endpoints |

## Develop

```bash
npm install
npm test                  # parser / classifier / SEO unit tests (node:test, no deps)

./node_modules/.bin/wrangler d1 migrations apply phd-postdoc-sweden --local
npm run ingest:local      # fetch official lists -> local D1
./node_modules/.bin/wrangler dev        # http://localhost:8787
```

## Deploy

```bash
./node_modules/.bin/wrangler d1 migrations apply phd-postdoc-sweden --remote
npm run ingest:remote     # populate from the official lists
printf '%s' "$REFRESH_TOKEN" | ./node_modules/.bin/wrangler secret put REFRESH_TOKEN
./node_modules/.bin/wrangler deploy
./node_modules/.bin/wrangler pages deploy public --project-name studysweden --branch main --commit-dirty=true
```

Verify live after deploy (a green deploy exit code is not verification): `/health`, `/api/jobs`, a `/job/<slug>` page, `/sitemap.xml`.

`scripts/indexnow.mjs` (after a deploy): submits the live sitemap URLs to IndexNow; `--dry-run` prints the payload.

## Notes and limits

- Titles and deadlines are copied from the universities' official list pages at ingest time. A posting can close early or be edited; the official advert always governs.
- Field is classified from title + department keywords (EN/SV) — a browsing aid, not an official category.
- Adding a university = one entry in `SOURCES` in `src/ingest.js` (Varbi, KTH-style, ReachMee and the JSON sources already share parsers); other recruitment systems need a small parser addition.
- Pages *Functions* silently did not fire under wrangler 4.171 in this layout (static assets served instead) — the Advanced-Mode `public/_worker.js` proxy is the working pattern.
- Made by [Prima](https://www.linkedin.com/in/primawan). Feedback: work.primawan@gmail.com.
