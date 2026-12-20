// Copy lint: renders every page with a fake D1 and fails on the AI-writing
// tells the humanizer skill (.claude/skills/humanizer) removes from site copy.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { buildSitemapXml, UNIVERSITIES } from "../src/index.js";
import { todayStr } from "../src/ingest.js";

const deadline = (() => {
  const d = new Date(`${todayStr()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 20);
  return d.toISOString().slice(0, 10);
})();

const JOB = {
  slug: "doctoral-student-in-ecology-uu-1",
  source: "uu",
  type: "phd",
  title: "Doctoral student in ecology",
  university: "Uppsala University",
  department: "",
  city: "Uppsala",
  field: "Biology",
  deadline,
  reference_no: "UFV-PA 2026/1",
  apply_url: "https://uu.varbi.com/what:job/jobID:1/",
  source_url: "https://uu.varbi.com/en/",
  published_on: todayStr(),
  first_seen: todayStr(),
  last_seen: todayStr(),
};
// One row shape answers every query: job lists, distinct values (v), grouped
// counts (n) and the board totals.
const ROW = { ...JOB, v: "Uppsala", n: 1, total: 1, phd: 1, postdoc: 0, researcher: 0, unis: 1 };

function fakeDb({ jobExists = true } = {}) {
  return {
    prepare(sql) {
      const stmt = {
        bind: () => stmt,
        first: async () => (/WHERE slug = \?/.test(sql) && !jobExists ? null : ROW),
        all: async () => ({ results: [ROW] }),
        run: async () => ({ success: true }),
      };
      return stmt;
    },
  };
}

const PAGES = [
  "/",
  "/?type=nothing",
  `/job/${JOB.slug}`,
  "/universities",
  "/universities/uppsala-university",
  "/universities/lund-university",
  "/phd-positions",
  "/postdoc-positions",
  "/researcher-positions",
  "/about",
  "/alerts",
  "/alerts?ok=1",
  "/support",
  "/llms.txt",
  "/llms-full.txt",
  "/robots.txt",
  "/no-such-page",
];

const AI_WORDS =
  /\b(delve\w*|tapestry|testament|pivotal|underscor\w*|showcas\w*|vibrant|seamless\w*|crucial|intricat\w*|foster\w*|garner\w*|interplay|game-changer|nestled|breathtaking|groundbreaking|boasts?|in today's|let's dive)\b/i;
const FLAG_EMOJI = /[\u{1F1E6}-\u{1F1FF}]/u;

function visibleText(body) {
  return body.replace(/<script\b[\s\S]*?<\/script>/gi, "").replace(/<style\b[\s\S]*?<\/style>/gi, "");
}

async function render(path, env) {
  const res = await worker.fetch(new Request(`https://studysweden.pages.dev${path}`), env);
  const raw = await res.text();
  return { status: res.status, text: visibleText(raw), raw };
}

for (const vars of [
  { DONATE_URL: "https://ko-fi.com/example", SWISH_URL: "https://buy.stripe.com/example" },
  { DONATE_URL: "", SWISH_URL: "" },
]) {
  const label = vars.DONATE_URL ? "with donation links" : "without donation links";
  test(`site copy has no em dashes, flag emoji or stock AI words (${label})`, async () => {
    const env = { DB: fakeDb(), ...vars };
    for (const path of PAGES) {
      const { status, text } = await render(path, env);
      assert.ok(status < 500, `${path} returned ${status}`);
      assert.ok(!text.includes("\u2014"), `${path} contains an em dash: ${text.slice(Math.max(0, text.indexOf("\u2014") - 80), text.indexOf("\u2014") + 40)}`);
      assert.doesNotMatch(text, FLAG_EMOJI, `${path} contains a flag emoji`);
      const m = text.match(AI_WORDS);
      assert.equal(m, null, `${path} contains "${m?.[0]}"`);
      assert.ok(!text.includes("${"), `${path} has an uninterpolated template placeholder`);
    }
    const missing = await render("/job/gone", { DB: fakeDb({ jobExists: false }), ...vars });
    assert.equal(missing.status, 404);
    assert.ok(!missing.text.includes("\u2014"));
  });
}

test("support page shows both payment buttons when both links are set", async () => {
  const env = { DB: fakeDb(), DONATE_URL: "https://ko-fi.com/example", SWISH_URL: "https://buy.stripe.com/example" };
  const { text } = await render("/support", env);
  assert.match(text, /href="https:\/\/ko-fi\.com\/example"/);
  assert.match(text, /href="https:\/\/buy\.stripe\.com\/example"/);
  assert.match(text, /Swish works with a Swedish bank account/);
});

test("university pages: open page is indexable, empty page is noindex, unknown slug is 404", async () => {
  const env = { DB: fakeDb(), DONATE_URL: "", SWISH_URL: "" };
  const open = await render("/universities/uppsala-university", env);
  assert.equal(open.status, 200);
  assert.match(open.text, /<h1 class="page-title">PhD, postdoc and researcher positions at Uppsala University<\/h1>/);
  assert.match(open.text, /There is 1 open position at Uppsala University/);
  assert.match(open.text, /<link rel="canonical" href="https:\/\/studysweden\.pages\.dev\/universities\/uppsala-university">/);
  assert.match(open.text, /content="index, follow/);
  assert.match(open.text, /advertises its vacancies in Varbi/);
  assert.match(open.raw, /"@type":"CollegeOrUniversity","name":"Uppsala University","alternateName":"Uppsala universitet","url":"https:\/\/www\.uu\.se\/"/);
  // The fake DB only knows Uppsala, so Lund has nothing open.
  const empty = await render("/universities/lund-university", env);
  assert.equal(empty.status, 200);
  assert.match(empty.text, /content="noindex, follow"/);
  assert.match(empty.text, /has no open PhD, postdoc or researcher positions/);
  assert.equal((await render("/universities/nowhere", env)).status, 404);
});

test("job pages link to their university page and mark fixed-term roles", async () => {
  const { text, raw } = await render(`/job/${JOB.slug}`, { DB: fakeDb(), DONATE_URL: "", SWISH_URL: "" });
  assert.match(text, /<a href="\/universities\/uppsala-university">Uppsala University<\/a>/);
  assert.match(text, /<th scope="row">Employment<\/th><td>Fixed-term<\/td>/);
  assert.match(raw, /"item":"https:\/\/studysweden\.pages\.dev\/universities\/uppsala-university"/);
  assert.match(raw, /"directApply":false/);
});

test("trailing slash redirects, share image is served, workers.dev hits are noindex", async () => {
  const env = { DB: fakeDb(), DONATE_URL: "", SWISH_URL: "" };
  const slash = await worker.fetch(new Request("https://studysweden.pages.dev/about/?x=1"), env);
  assert.equal(slash.status, 301);
  assert.equal(slash.headers.get("location"), "/about?x=1");
  const img = await worker.fetch(new Request("https://studysweden.pages.dev/og.png"), env);
  assert.equal(img.headers.get("content-type"), "image/png");
  const bytes = new Uint8Array(await img.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  const direct = await worker.fetch(new Request("https://phd-postdoc-sweden.example.workers.dev/"), env);
  assert.equal(direct.headers.get("x-robots-tag"), "noindex");
  const proxied = await worker.fetch(new Request("https://phd-postdoc-sweden.example.workers.dev/", { headers: { "x-forwarded-host": "studysweden.pages.dev" } }), env);
  assert.equal(proxied.headers.get("x-robots-tag"), null);
  const home = await proxied.text();
  assert.match(home, /<meta property="og:image" content="https:\/\/studysweden\.pages\.dev\/og\.png">/);
  assert.match(home, /<meta name="twitter:card" content="summary_large_image">/);
});

test("/alerts is noindex", async () => {
  const { text } = await render("/alerts", { DB: fakeDb(), DONATE_URL: "", SWISH_URL: "" });
  assert.match(text, /content="noindex, follow"/);
});

test("site is branded Research Jobs Sweden and keeps the former name as alternateName", async () => {
  const env = { DB: fakeDb(), DONATE_URL: "", SWISH_URL: "" };
  const { raw } = await render("/support", env);
  assert.match(raw, /<a class="brand" href="\/">Research Jobs Sweden<span class="dot">\.<\/span><\/a>/);
  assert.match(raw, /<title>Support · Research Jobs Sweden<\/title>/);
  assert.match(raw, /<h1 class="page-title">Support Research Jobs Sweden<\/h1>/);
  const home = await render("/", env);
  assert.match(home.raw, /"name":"Research Jobs Sweden","alternateName":"PhD & Postdoc Sweden"/);
  const llms = await render("/llms.txt", env);
  assert.match(llms.raw, /^# Research Jobs Sweden\n/);
  assert.match(llms.raw, /called PhD & Postdoc Sweden until December 2026/);
});

test("type pages have their own title, intro, canonical and breadcrumb", async () => {
  const env = { DB: fakeDb(), DONATE_URL: "", SWISH_URL: "" };
  const phd = await render("/phd-positions", env);
  assert.equal(phd.status, 200);
  assert.match(phd.raw, /<title>PhD positions in Sweden · Research Jobs Sweden<\/title>/);
  assert.match(phd.raw, /<h1 class="page-title">PhD positions in Sweden<\/h1>/);
  assert.match(phd.raw, /doktorandtjänst/);
  assert.match(phd.raw, /There is 1 open PhD position at 1 university on /);
  assert.match(phd.raw, /<link rel="canonical" href="https:\/\/studysweden\.pages\.dev\/phd-positions">/);
  assert.match(phd.raw, /"@type":"BreadcrumbList".*"name":"PhD positions"/);
  assert.match(phd.raw, /<a href="\/universities\/uppsala-university">Uppsala University<\/a> \(1\)/);
  const postdoc = await render("/postdoc-positions", env);
  assert.match(postdoc.raw, /postdoktor/);
  const researcher = await render("/researcher-positions", env);
  assert.match(researcher.raw, /forskningsassistent/);
  // Board tiles and the footer link to the type pages.
  const home = await render("/", env);
  assert.match(home.raw, /<a class="stat" href="\/phd-positions">/);
  assert.match(home.raw, /<p class="footer-links"><a href="\/phd-positions">PhD positions<\/a> · <a href="\/postdoc-positions">Postdoc positions<\/a>/);
});

test("sitemap lists type pages dated by their newest job", () => {
  const xml = buildSitemapXml(
    [
      { slug: "a", type: "phd", university: "Uppsala University", first_seen: "2026-12-01" },
      { slug: "b", type: "phd", university: "Uppsala University", first_seen: "2026-12-09" },
      { slug: "c", type: "postdoc", university: "Lund University", first_seen: "2026-12-04" },
    ],
    "2026-12-20"
  );
  assert.ok(xml.includes("<loc>https://studysweden.pages.dev/phd-positions</loc><lastmod>2026-12-09</lastmod>"));
  assert.ok(xml.includes("<loc>https://studysweden.pages.dev/postdoc-positions</loc><lastmod>2026-12-04</lastmod>"));
  assert.ok(!xml.includes("/researcher-positions"));
});

test("support links sit in the made-by strip, not the nav", async () => {
  const withLinks = await render("/about", { DB: fakeDb(), DONATE_URL: "https://ko-fi.com/example", SWISH_URL: "https://buy.stripe.com/example" });
  const REASON_EN = /<span class="support-reason">Denmark, Norway and Finland are next, so we need more server capacity than the free hosting plan gives us\.<\/span>/.source;
  assert.match(withLinks.raw, new RegExp(String.raw`<span>Support this project on <a href="https:\/\/ko-fi\.com\/example" target="_blank" rel="noopener">Ko-fi<\/a> or <a href="https:\/\/buy\.stripe\.com\/example" target="_blank" rel="noopener" title="Swish or card, through Stripe">Swish<\/a>\. ` + REASON_EN + String.raw`<\/span>`));
  assert.doesNotMatch(withLinks.raw, /<nav class="main"[\s\S]*?href="\/support"[\s\S]*?<\/nav>/);
  const without = await render("/about", { DB: fakeDb(), DONATE_URL: "", SWISH_URL: "" });
  assert.match(without.raw, new RegExp(String.raw`<span><a href="\/support">Support this project<\/a>\. ` + REASON_EN + String.raw`<\/span>`));
  // Swedish, in the Swedish support page's words.
  const sv = await render("/sv/about", { DB: fakeDb(), DONATE_URL: "https://ko-fi.com/example", SWISH_URL: "https://buy.stripe.com/example" });
  assert.match(sv.raw, /Swish<\/a>\. <span class="support-reason">Danmark, Norge och Finland står på tur, så vi behöver mer serverkapacitet än den kostnadsfria planen ger\.<\/span><\/span>/);
  // The sticky bar drops the reason on phones; the top strip keeps it.
  assert.match(withLinks.raw, /@media \(max-width:600px\)\{\.support-float \.support-reason\{display:none\}\}/);
});

test("donation line has a sticky copy that appears once the header scrolls away", async () => {
  const env = { DB: fakeDb(), DONATE_URL: "https://ko-fi.com/example", SWISH_URL: "https://buy.stripe.com/example" };
  const { raw } = await render("/phd-positions", env);
  assert.match(raw, /<aside id="support-float" class="support-float" hidden aria-label="Support this project"><div class="in"><span>Support this project on <a href="https:\/\/ko-fi\.com\/example"/);
  assert.match(raw, /new IntersectionObserver\(/);
  assert.match(raw, /\.support-float\{position:fixed;/);
  // Not on /support itself, which has the full buttons.
  const support = await render("/support", env);
  assert.doesNotMatch(support.raw, /id="support-float"/);
});

test("field filter: groups computing subfields and keeps the old label working", async () => {
  const seen = [];
  const recordingDb = {
    prepare(sql) {
      const stmt = {
        bind: (...b) => { seen.push({ sql, binds: b }); return stmt; },
        first: async () => ROW,
        all: async () => ({ results: /GROUP BY field/.test(sql)
          ? [{ v: "AI & machine learning", n: 5 }, { v: "Mathematics", n: 2 }, { v: "Chemistry", n: 3 }, { v: "Interdisciplinary", n: 1 }]
          : [ROW] }),
        run: async () => ({ success: true }),
      };
      return stmt;
    },
  };
  const env = { DB: recordingDb };
  const board = await render("/?field=Mathematics%20%26%20computer%20science", env);
  // The old single label maps to the group, which is selected in the dropdown.
  assert.match(board.raw, /<optgroup label="Computer science &amp; mathematics"><option value="Computer science &amp; mathematics" selected>All computer science &amp; mathematics \(7\)<\/option><option value="AI &amp; machine learning">AI &amp; machine learning \(5\)<\/option><option value="Computer science">Computer science \(0\)<\/option>/);
  assert.match(board.raw, /<optgroup label="Other fields"><option value="Chemistry">Chemistry \(3\)<\/option><option value="Interdisciplinary">Interdisciplinary \(1\)<\/option><\/optgroup>/);
  const jobsQuery = seen.find((q) => /SELECT \* FROM jobs WHERE/.test(q.sql) && /field IN/.test(q.sql));
  assert.ok(jobsQuery, "board query filters by field IN (...)");
  assert.deepEqual(jobsQuery.binds.slice(1), ["AI & machine learning", "Computer science", "Data science & statistics", "Software engineering", "Mathematics"]);

  seen.length = 0;
  await render("/api/jobs?field=AI%20%26%20machine%20learning", env);
  const one = seen.find((q) => /field IN \(\?\)/.test(q.sql));
  assert.deepEqual(one.binds.slice(1), ["AI & machine learning"]);
});

const SV_PAGES = [
  "/sv",
  "/sv?type=nothing",
  `/sv/job/${JOB.slug}`,
  "/sv/universities",
  "/sv/universities/uppsala-university",
  "/sv/phd-positions",
  "/sv/postdoc-positions",
  "/sv/researcher-positions",
  "/sv/about",
  "/sv/alerts",
  "/sv/alerts?ok=1",
  "/sv/support",
];

test("Swedish pages: same copy rules, lang=sv, Swedish links and hreflang", async () => {
  const env = { DB: fakeDb(), DONATE_URL: "https://ko-fi.com/example", SWISH_URL: "https://buy.stripe.com/example" };
  for (const path of SV_PAGES) {
    const { status, text, raw } = await render(path, env);
    assert.equal(status, 200, `${path} returned ${status}`);
    assert.ok(!text.includes("\u2014"), `${path} contains an em dash`);
    assert.doesNotMatch(text, FLAG_EMOJI, `${path} contains a flag emoji`);
    assert.ok(!text.includes("${"), `${path} has an uninterpolated template placeholder`);
    assert.match(raw, /<html lang="sv">/, `${path} is not lang=sv`);
    // Internal links stay on the Swedish side; English is reached only through the toggle.
    const internal = [...raw.matchAll(/href="(\/[^"#]*)"/g)].map((m) => m[1]);
    const english = internal.filter((h) => !h.startsWith("/sv") && !/^\/[a-f0-9]{32}\.txt$/.test(h));
    // The two exceptions are the header toggle and the footer link, both to this page in English.
    const toggle = raw.match(/class="lang-switch" href="(\/[^"]*)" hreflang="en" lang="en">English<\/a>/);
    assert.ok(toggle, `${path} has no language toggle`);
    assert.deepEqual(english, [toggle[1], toggle[1]], `${path} links to English pages: ${english.join(", ")}`);
  }
  const board = await render("/sv?field=Biology", env);
  assert.match(board.raw, /<h1>Doktorand-, postdoktor- och forskartjänster i Sverige<\/h1>/);
  assert.match(board.raw, /<form method="get" action="\/sv">/);
  assert.match(board.raw, /<link rel="canonical" href="https:\/\/studysweden\.pages\.dev\/sv">/);
  assert.match(board.raw, /<link rel="alternate" hreflang="en" href="https:\/\/studysweden\.pages\.dev\/">/);
  assert.match(board.raw, /<link rel="alternate" hreflang="sv" href="https:\/\/studysweden\.pages\.dev\/sv">/);
  assert.match(board.raw, /<link rel="alternate" hreflang="x-default" href="https:\/\/studysweden\.pages\.dev\/">/);
  // The toggle keeps the filters.
  assert.match(board.raw, /class="lang-switch" href="\/\?field=Biology" hreflang="en"/);
  assert.match(board.raw, /Stöd projektet via <a href="https:\/\/ko-fi\.com\/example"/);
  assert.match(board.raw, /b\.textContent=on\?"★ Sparad":"☆ Spara"/);

  const job = await render(`/sv/job/${JOB.slug}`, env);
  assert.match(job.raw, /<th scope="row">Sista ansökningsdag<\/th>/);
  assert.match(job.raw, /<th scope="row">Anställning<\/th><td>Tidsbegränsad<\/td>/);
  assert.match(job.raw, /"description":"Doktorandtjänst vid Uppsala universitet/);
  assert.match(job.raw, /href="\/sv\/universities\/uppsala-university"/);

  const about = await render("/sv/about", env);
  assert.match(about.raw, /"@type":"FAQPage","inLanguage":"sv"/);
  assert.match(about.text, /Hur söker jag en doktorandtjänst i Sverige\?/);
});

test("English pages link to their Swedish version", async () => {
  const { raw } = await render("/universities/uppsala-university", { DB: fakeDb() });
  assert.match(raw, /<html lang="en">/);
  assert.match(raw, /class="lang-switch" href="\/sv\/universities\/uppsala-university" hreflang="sv" lang="sv">Svenska<\/a>/);
  assert.match(raw, /<link rel="alternate" hreflang="sv" href="https:\/\/studysweden\.pages\.dev\/sv\/universities\/uppsala-university">/);
});

test("/sv has no API, feeds or files; trailing slash redirects; alerts POST returns to /sv/alerts", async () => {
  const env = { DB: fakeDb() };
  for (const path of ["/sv/api/jobs", "/sv/robots.txt", "/sv/sitemap.xml", "/sv/og.png", "/sv/llms.txt", "/sv/nope"]) {
    const { status, raw } = await render(path, env);
    assert.equal(status, 404, path);
    assert.match(raw, /<h1>Sidan finns inte<\/h1>/, path);
  }
  const slash = await worker.fetch(new Request("https://studysweden.pages.dev/sv/"), env);
  assert.equal(slash.status, 301);
  assert.equal(slash.headers.get("location"), "/sv");
  const post = await worker.fetch(
    new Request("https://studysweden.pages.dev/sv/alerts", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-host": "studysweden.pages.dev" },
      body: "email=a%40example.org&type_pref=phd&website=",
    }),
    env
  );
  assert.equal(post.status, 303);
  assert.equal(post.headers.get("location"), "https://studysweden.pages.dev/sv/alerts?ok=1");
});

test("sitemap lists every page in English and Swedish", () => {
  const xml = buildSitemapXml([{ slug: "a", type: "phd", university: "Uppsala University", first_seen: "2026-12-01" }], "2026-12-20");
  assert.ok(xml.includes("<loc>https://studysweden.pages.dev/sv</loc><lastmod>2026-12-20</lastmod>"));
  assert.ok(xml.includes("<url><loc>https://studysweden.pages.dev/sv/about</loc></url>"));
  assert.ok(xml.includes("<loc>https://studysweden.pages.dev/sv/job/a</loc><lastmod>2026-12-01</lastmod>"));
  assert.ok(xml.includes("<loc>https://studysweden.pages.dev/sv/universities/uppsala-university</loc>"));
});

test("Swedish pages use the universities' Swedish names; values and URLs stay English", async () => {
  // Every university has a Swedish name; two use the same name in both languages.
  assert.deepEqual(
    UNIVERSITIES.filter((u) => u.nameSv === u.name).map((u) => u.name).sort(),
    ["Jönköping University", "Karolinska Institutet"]
  );
  const env = { DB: fakeDb() };
  const board = await render("/sv", env);
  assert.match(board.raw, /<p class="meta">Uppsala universitet<br>/);
  const job = await render(`/sv/job/${JOB.slug}`, env);
  assert.match(job.raw, /<title>Doctoral student in ecology, Uppsala universitet/);
  assert.match(job.raw, /<a href="\/sv\/universities\/uppsala-university">Uppsala universitet<\/a>/);
  assert.match(job.raw, /"hiringOrganization":\{"@type":"Organization","name":"Uppsala universitet"/);

  const uni = await render("/sv/universities/uppsala-university", env);
  assert.match(uni.raw, /<h1 class="page-title">Doktorand-, postdoktor- och forskartjänster vid Uppsala universitet<\/h1>/);
  assert.match(uni.raw, /"@type":"CollegeOrUniversity","name":"Uppsala universitet","alternateName":"Uppsala University"/);
  assert.match(uni.raw, /Uppsala universitet annonserar sina lediga tjänster i Varbi/);
  assert.match(uni.raw, /<a href="\/sv\/universities\/kth-royal-institute-of-technology">KTH Kungliga Tekniska högskolan<\/a>/);

  // The hub sorts by the Swedish name, so Örebro comes last.
  const hub = await render("/sv/universities", env);
  const names = [...hub.raw.matchAll(/<article class="uni-card">\s*<h2><a href="[^"]*">([^<]*)<\/a>/g)].map((m) => m[1]);
  assert.equal(names.length, UNIVERSITIES.length);
  assert.equal(names[names.length - 1], "Örebro universitet");
  assert.ok(names.includes("Göteborgs universitet") && !names.includes("University of Gothenburg"));

  // English pages keep the English names and point at the Swedish one as an alternate name.
  const en = await render("/universities/uppsala-university", env);
  assert.match(en.raw, /"@type":"CollegeOrUniversity","name":"Uppsala University","alternateName":"Uppsala universitet"/);
  assert.doesNotMatch(en.text, /Uppsala universitet/);
});

test("Swedish university filter shows Swedish names but keeps English values", async () => {
  const db = {
    prepare(sql) {
      const stmt = {
        bind: () => stmt,
        first: async () => ROW,
        all: async () => ({
          results: /SELECT DISTINCT university/.test(sql)
            ? [{ v: "Lund University" }, { v: "University of Gothenburg" }, { v: "Örebro University" }]
            : [ROW],
        }),
        run: async () => ({ success: true }),
      };
      return stmt;
    },
  };
  const { raw } = await render("/sv?uni=Lund%20University", { DB: db });
  assert.match(
    raw,
    /<option value="">Alla lärosäten<\/option><option value="University of Gothenburg">Göteborgs universitet<\/option><option value="Lund University" selected>Lunds universitet<\/option><option value="Örebro University">Örebro universitet<\/option><\/select>/
  );
  const en = await render("/?uni=Lund%20University", { DB: db });
  assert.match(en.raw, /<option value="Lund University" selected>Lund University<\/option>/);
});
