# Research Jobs Sweden

Called PhD & Postdoc Sweden until December 2026. The repository, Worker and D1 database keep the old `phd-postdoc-sweden` name.

A public board of open PhD (doctoral), postdoc and researcher vacancies at Swedish universities, in one list sorted by closing date. Every listing links to the university's official posting. The board never collects applications and never charges a fee.

**Live: https://studysweden.pages.dev**

## What it does

- Aggregates official Swedish university vacancy pages daily and keeps only PhD/doctoral, postdoc and researcher roles.
- Search and filter by position type (PhD / postdoc / researcher), field, university and city; lists are sorted by deadline with urgency badges ("Closes today", "3 days left").
- Computing is split into five fields: AI & machine learning, Computer science, Data science & statistics, Mathematics and Software engineering. The field dropdown groups them under "Computer science & mathematics", so you can pick the whole group or one subfield, and shows a count next to each field.
- Each listing has a detail page with deadline, department, city, reference number where the university publishes one, and a link to the official application page.
- Visitors can star positions into a shortlist stored on their own device. There are no accounts and no tracking, and the shortlist is only stored after cookie consent.
- `/alerts` saves email-alert preferences (email sending is not wired up yet; the page says so).
- `/support` explains the planned Nordic expansion (Denmark, Norway, Finland) and links to a "buy us a coffee" page (Ko-fi) and a Stripe payment page that takes Swish and cards. The board and job pages carry a short version of the same ask, and the yellow strip at the top of every page says "Support this project on Ko-fi or Swish" with both links, followed by the reason in the `/support` page's words: "Denmark, Norway and Finland are next, so we need more server capacity than the free hosting plan gives us." Once the header scrolls out of view, the same line stays pinned to the top of the screen (except on `/support`); on screens narrower than 600px the pinned copy drops the reason so it stays one line. Its × hides it for that page view, and nothing is stored. The footer links to `/support`.

## Stack

- **Cloudflare Workers + D1**, server-rendered HTML, zero runtime dependencies (`src/index.js`).
- **Cloudflare Pages** (`studysweden` project) as the public host: `public/_worker.js` forwards every request to the Worker (Pages cannot run cron triggers or D1, so the Worker owns the app and its daily ingest).
- Daily cron (`0 5 * * *`) re-ingests the official vacancy lists (`scheduled()` → `src/ingest.js`).

## Sources

32 official vacancy lists, all server-rendered pages or public JSON, no API keys:

| System | Universities |
| --- | --- |
| Varbi portals | Uppsala, Stockholm, Umeå, Karolinska Institutet, Lund, Karlstad, Mid Sweden, University West, Halmstad, Kristianstad, Swedish Defence University, Marie Cederschiöld, Sophiahemmet, Gävle, Jönköping |
| Varbi public jobs API | Stockholm School of Economics |
| KTH vacancy table | KTH Royal Institute of Technology |
| ReachMee list page | University of Gothenburg, Chalmers, Luleå, Blekinge (BTH), SLU, Mälardalen, Södertörn, Borås, Skövde, GIH |
| ReachMee cards | Malmö University |
| Public JSON listings API | Linköping University |
| Platsbanken / JobTech search API | Linnaeus University (lnu.se serves bots a challenge page; apply links still go to LNU's own posting) |
| Custom pages | Örebro University (cards), Dalarna University (form-POST vacancy block) |

Kept roles:

- **PhD**: PhD / doctoral / doktorand / forskarstuderande.
- **Postdoc**: postdoc / postdoktor / postdoctoral (checked first, so "postdoctoral researcher" is a postdoc).
- **Researcher**: researcher / forskare (incl. assistant, associate, senior, guest), research assistant / forskningsassistent / forskarassistent, research fellow / associate / scientist, staff scientist.

Professors, lecturers, adjunkter, amanuenser, research engineers / forskningsingenjörer, coordinators, administrators and other support roles are dropped at ingest. Rows past their deadline are deleted on every run and never shown.

Ingest is per-source isolated: one failing source neither aborts the refresh nor prunes its existing rows. A source counts as OK when its list parses to at least one valid listing (title + deadline) of any role. A small university with nothing relevant open today is therefore a real "zero" and its withdrawn rows are pruned, while a page with no parseable listings at all is treated as "markup changed" and skipped rather than wiping that university. Pruning (expired rows everywhere + withdrawn rows of OK sources) is a single D1 query per run. Deadlines come only from the deadline cell/label, never a row-wide first-date fallback. "Today" is the Europe/Stockholm calendar date. HTML entities (`J&ouml;nk&ouml;ping`, `&#229;`) are decoded once at ingest.

**Plan limits.** Each daily run makes one fetch per source plus one D1 upsert per source with open rows and one prune (32 sources → ≤ 33 queries). The Workers Free plan allows 50 fetch subrequests and 50 D1 queries per invocation, so it tops out around 45 sources, and its 10 ms CPU budget is tight: parsing all 32 lists (~3.6 MB) measured ~12 ms CPU locally. If the cron logs CPU-limit errors, move to the Workers Paid plan (or shard sources across several crons). The Nordic expansion needs the Paid plan. The board renders up to 1,000 rows per page (Sweden is ~580 with researcher roles); the Nordic expansion will need pagination.

## SEO / AEO

- Canonical URLs on `studysweden.pages.dev`. OpenGraph and Twitter tags with a 1200×630 share image (`/og.png`, built by `scripts/og-image.mjs` into `src/og-image.js`). Titles over 70 characters drop the site name.
- A page per position type (`/phd-positions`, `/postdoc-positions`, `/researcher-positions`) for searches like "PhD positions in Sweden", linked from the board's count tiles, job pages and the footer of every page.
- A page per university (`/universities/<slug>`) with its own title, intro and job list, so searches like "PhD positions Uppsala University" have a page to land on. A university with nothing open is noindex until it has.
- noindex on 404s, on `/alerts`, and on every response served straight from the `workers.dev` origin (the Pages proxy sets `x-forwarded-host`; requests without it get `X-Robots-Tag: noindex`). `/about/` style URLs 301 to `/about`.
- JSON-LD: `WebSite` + `Organization` + `ItemList` on the board; `JobPosting` + `BreadcrumbList` on every job page (`directApply: false`, deadline at 23:59 Stockholm time, `TEMPORARY` for PhD and postdoc roles, the university's own site as `sameAs`); `CollectionPage` about a `CollegeOrUniversity` on each university page; `FAQPage` on `/about` backed by a visible FAQ.
- Dynamic `/sitemap.xml` (static pages, university pages and every open job; a job's `lastmod` is the day it was first seen, not the daily refresh), `/robots.txt`, `/llms.txt` and `/llms-full.txt` for AI answer engines, and an IndexNow key endpoint with `scripts/indexnow.mjs` to submit URLs to Bing/Yandex/Naver/Seznam.

## Routes

| Route | What |
| --- | --- |
| `/` | Board: filters, sorted by deadline |
| `/job/<slug>` | Listing detail + similar roles |
| `/universities` | Coverage per university |
| `/universities/<slug>` | Every open position at one university |
| `/phd-positions`, `/postdoc-positions`, `/researcher-positions` | Every open position of one type, with a short explanation of the role |
| `/about` | How Swedish PhD/postdoc hiring works + FAQ |
| `/alerts` | Save alert preferences (GET form, POST submit) |
| `/support` | Nordic expansion, Ko-fi and Stripe (Swish) donation links |
| `/api/jobs` | JSON list, same filters as the board (`?type=phd\|postdoc\|researcher&field=Chemistry&q=…`; `field=Computer science & mathematics` returns all five computing fields) |
| `/api/refresh` | `POST` with `x-refresh-token` runs ingest on demand (401 without, 503 if secret unset) |
| `/health` | `{ok, open_positions}` |
| `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/llms-full.txt`, `/og.png` | SEO/AEO endpoints and the share image |
| `/sv`, `/sv/job/<slug>`, `/sv/universities[/<slug>]`, `/sv/phd-positions` … `/sv/about`, `/sv/alerts`, `/sv/support` | Swedish version of every page. The API, feeds and files exist only once, so `/sv/api/…` and the like return 404 |

## Languages

Every page has an English URL and a Swedish one under `/sv`. A Svenska/English link in the header (and one in the footer) goes to the same page in the other language and keeps the filters. Pages set `<html lang>`, a canonical URL in their own language and `hreflang` alternates (en, sv, x-default = en), and the sitemap lists both versions.

The language belongs to one request. It is kept in `AsyncLocalStorage` (compatibility flag `nodejs_als` in `wrangler.jsonc`), because a module-level variable would leak between requests that the Worker serves at the same time. In `src/index.js`, `T(en, sv)` picks a string, `L(path)` turns a path into the current language, and `fieldLabel()` and `typePageText()` give the Swedish names of fields and position types. Swedish pages use each university's official Swedish name (`UNI_NAMES_SV` in `src/index.js`, for example Uppsala universitet, Lunds universitet) and sort by it. The English name remains the stored value, so filter values, URLs and the API are the same in both languages, and the university markup lists the other language's name as `alternateName`. Job titles and departments are shown as the university wrote them. The Swedish copy was written alongside the English and has not yet been proofread by a native speaker.

## Develop

```bash
npm install
npm test                  # parser, classifier, SEO and copy-lint tests (node:test, no deps)

./node_modules/.bin/wrangler d1 migrations apply phd-postdoc-sweden --local
npm run ingest:local      # fetch official lists -> local D1
./node_modules/.bin/wrangler dev        # http://localhost:8787
```

Site copy follows the humanizer skill in `.claude/skills/humanizer/` (MIT, by Siqi Chen, taken from the Hermes Agent bundled skills). Claude Code loads it when you edit page text. `tests/copy.test.mjs` renders every page in both languages and fails on em dashes, flag emoji and stock AI words, and on Swedish pages that link to English ones (other than the language toggle).

## Donations ("buy us a coffee")

Two variables in `wrangler.jsonc` → `vars` control the links. Redeploy after changing either.

- `DONATE_URL` is the main "Buy us a coffee" button, shown on `/support`, the board and job pages. It points at a free Ko-fi page (`https://ko-fi.com/<name>`), which charges no platform fee on one-off donations (only the PayPal or Stripe processing fee), needs no donor account and takes cards and PayPal.
- `SWISH_URL` is an optional second button on `/support`, also linked as "Swish" in the top strip: a Stripe Payment Link with Swish enabled, which is the cheapest way for Swedish donors to give.

Both must be `https://` URLs. When `DONATE_URL` is empty the site shows no coffee button and `/support` says the link is coming. Both are plain outbound links with no third-party widget script, so the CSP stays unchanged. `vars` in `wrangler.jsonc` overwrite variables set in the Cloudflare dashboard on each `wrangler deploy`, so set them in the file.

## Deploy

```bash
./node_modules/.bin/wrangler d1 migrations apply phd-postdoc-sweden --remote   # includes 0002: adds the 'researcher' type
npm run ingest:remote     # populate from the official lists
printf '%s' "$REFRESH_TOKEN" | ./node_modules/.bin/wrangler secret put REFRESH_TOKEN
./node_modules/.bin/wrangler deploy
./node_modules/.bin/wrangler pages deploy public --project-name studysweden --branch main --commit-dirty=true
```

Verify live after deploy (a green deploy exit code is not verification): `/health`, `/api/jobs`, a `/job/<slug>` page, `/sitemap.xml`.

`scripts/indexnow.mjs` (after a deploy): submits the live sitemap URLs to IndexNow; `--dry-run` prints the payload.

`scripts/reclassify.mjs --remote` (after changing the field or type rules): recomputes field and type for every stored row so the board shows the change before the next daily ingest. `--local` runs it against the `wrangler dev` database, and `--dry-run` only prints the changes.

## Notes and limits

- Titles and deadlines are copied from the universities' official list pages at ingest time. A posting can close early or be edited; the official advert always governs.
- Field is classified from title keywords (EN/SV), with the department name as a fallback when the title has none. The rules are in `FIELD_RULES` in `src/ingest.js`, first match wins. It is a browsing aid, not an official category. The old label "Mathematics & computer science" still works in links and maps to the new group.
- Adding a university = one entry in `SOURCES` in `src/ingest.js` (Varbi tenants: `kind: "varbi"`; ReachMee "main" list pages: `kind: "reachmee"` with a `city`; KTH-style and JSON sources already share parsers) plus its EN/SV names in `UNI_ALIASES`; other recruitment systems need a small parser addition.
- Pages *Functions* silently did not fire under wrangler 4.171 in this layout (static assets were served instead). The Advanced-Mode `public/_worker.js` proxy is the pattern that works.
- Made by [Prima](https://www.linkedin.com/in/primawan). Feedback: work.primawan@gmail.com.
