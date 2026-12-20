// Research Jobs Sweden: public board over official university vacancy lists.
// One Worker + one D1. Server-rendered HTML, no runtime dependencies.
// Daily cron (see wrangler.jsonc) re-ingests the official list pages via
// src/ingest.js; POST /api/refresh (token header) triggers the same run on demand.

import { SOURCES, ingestAll, todayStr, slugify, FIELDS, FIELD_GROUPS, FIELD_ALIASES } from "./ingest.js";
import { OG_IMAGE_PNG_BASE64 } from "./og-image.js";

const SITE = "Research Jobs Sweden";
// Name until December 2026, kept as alternateName in the site markup so
// search engines connect the old name to the new one.
const FORMER_SITE_NAME = "PhD & Postdoc Sweden";
// Public canonical host. The app is served here (Pages front door) and on the
// workers.dev origin behind it; canonical/sitemap/JSON-LD always point here.
const CANONICAL_BASE = "https://studysweden.pages.dev";

// IndexNow key (32 hex). Served verbatim at /<key>.txt by the Worker so the
// key file needs no Pages asset deploy; scripts/indexnow.mjs submits from
// this same constant's value.
const INDEXNOW_KEY = "a6dcb706ea31a0cf2154998af84704d1";
const INDEXNOW_KEY_FILE = `${INDEXNOW_KEY}.txt`;

// Fallback snapshot for /llms.txt if the D1 count query ever fails; the
// handler normally renders live counts labelled with today's date.
const GEO_SNAPSHOT_FALLBACK = { total: 278, phd: 171, postdoc: 107, researcher: 0, unis: 14, date: "2026-12-08" };

// Position types (must match TYPES / the jobs.type CHECK constraint).
const TYPE_LABEL = { phd: "PhD position", postdoc: "Postdoc", researcher: "Researcher role" };
const TYPE_LONG = { phd: "PhD position", postdoc: "Postdoc position", researcher: "Researcher position" };
// Swedish doctoral and postdoc employment is always fixed-term; researcher
// roles can be either, so they carry no employment type.
const FIXED_TERM = new Set(["phd", "postdoc"]);

// One indexable page per position type. The board's ?type= filter stays a
// filter view (canonical /); these pages have their own title, intro and
// markup for searches like "PhD positions in Sweden".
export const TYPE_PAGES = {
  phd: {
    path: "/phd-positions",
    title: "PhD positions in Sweden",
    nav: "PhD positions",
    noun: ["PhD position", "PhD positions"],
    about:
      "A PhD position in Sweden (doktorandtjänst) is a paid job. You are employed by the university, usually for four years full-time, and admitted to a doctoral programme at the same time. The advert covers both, and its deadline is final.",
  },
  postdoc: {
    path: "/postdoc-positions",
    title: "Postdoc positions in Sweden",
    nav: "Postdoc positions",
    noun: ["postdoc position", "postdoc positions"],
    about:
      "A postdoc in Sweden (postdoktor) is a fixed-term research job for someone who already has a doctorate, usually for two to three years. Many adverts ask for a PhD awarded within roughly the last three years, and some want it from a different university than the one hiring.",
  },
  researcher: {
    path: "/researcher-positions",
    title: "Researcher positions in Sweden",
    nav: "Researcher positions",
    noun: ["researcher position", "researcher positions"],
    about:
      "This list covers researchers (forskare) at assistant, associate and senior level, research assistants (forskningsassistent), research fellows and staff scientists at Swedish universities. Research assistant roles usually don't need a doctorate, and researcher roles usually do. Most are fixed-term and paid for by a research project.",
  },
};
const TYPE_BY_PATH = new Map(Object.entries(TYPE_PAGES).map(([type, t]) => [t.path, type]));

// University home pages (keys match SOURCES). Used as hiringOrganization.sameAs
// in JobPosting markup and linked from each university page.
const UNI_SITES = {
  "varbi-uu": "https://www.uu.se/",
  "varbi-su": "https://www.su.se/",
  "varbi-umu": "https://www.umu.se/",
  "varbi-ki": "https://ki.se/",
  "varbi-lu": "https://www.lu.se/",
  "varbi-kau": "https://www.kau.se/",
  "varbi-miun": "https://www.miun.se/",
  "varbi-hv": "https://www.hv.se/",
  "varbi-hh": "https://www.hh.se/",
  "varbi-hkr": "https://www.hkr.se/",
  "varbi-fhs": "https://www.fhs.se/",
  "varbi-mchs": "https://www.mchs.se/",
  "varbi-shh": "https://www.shh.se/",
  "varbi-hig": "https://www.hig.se/",
  "varbi-ju": "https://ju.se/",
  kth: "https://www.kth.se/",
  gu: "https://www.gu.se/",
  chalmers: "https://www.chalmers.se/",
  ltu: "https://www.ltu.se/",
  bth: "https://www.bth.se/",
  slu: "https://www.slu.se/",
  mdu: "https://www.mdu.se/",
  sh: "https://www.sh.se/",
  hb: "https://www.hb.se/",
  his: "https://www.his.se/",
  gih: "https://www.gih.se/",
  sse: "https://www.hhs.se/",
  lnu: "https://lnu.se/",
  du: "https://www.du.se/",
  liu: "https://liu.se/",
  oru: "https://www.oru.se/",
  mau: "https://mau.se/",
};

export function uniSlug(name) {
  return slugify(name).replace(/^the-/, "");
}

// One entry per university on the board, in SOURCES order.
export const UNIVERSITIES = SOURCES.map((s) => ({
  name: s.university,
  slug: uniSlug(s.university),
  source: s,
  website: UNI_SITES[s.key] || null,
}));
const UNI_BY_SLUG = new Map(UNIVERSITIES.map((u) => [u.slug, u]));
const UNI_BY_NAME = new Map(UNIVERSITIES.map((u) => [u.name, u]));

// Board page for a university; unknown names fall back to the board filter.
export function uniPath(name) {
  const u = UNI_BY_NAME.get(name);
  return u ? `/universities/${u.slug}` : `/?uni=${encodeURIComponent(name)}`;
}

// UTC offset of Europe/Stockholm on a date ("+01:00" in winter, "+02:00" in
// summer), so a deadline ends at 23:59 Swedish time in the markup.
export function stockholmOffset(date) {
  const name =
    new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Stockholm", timeZoneName: "longOffset" })
      .formatToParts(new Date(`${date}T12:00:00Z`))
      .find((part) => part.type === "timeZoneName")?.value || "";
  const m = /GMT([+-]\d{2}:\d{2})/.exec(name);
  return m ? m[1] : "+01:00";
}

let ogBytes = null;
function ogImageBytes() {
  ogBytes ||= Uint8Array.from(atob(OG_IMAGE_PNG_BASE64), (c) => c.charCodeAt(0));
  return ogBytes;
}

function joinAnd(items) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function typeBadge(type) {
  const known = Object.hasOwn(TYPE_LABEL, type);
  return `<span class="badge${known ? ` badge-${type}` : ""}">${esc(known ? TYPE_LABEL[type] : type)}</span>`;
}

// Optional donation link ("buy us a coffee"): a Ko-fi / Buy Me a Coffee /
// Stripe Payment Link URL set as the DONATE_URL var in wrangler.jsonc.
// Empty or non-https = no donate button anywhere; /support then says the
// link is coming instead of pointing at nothing. Read from env per request.
let donateUrl = "";
// Optional second payment link on /support only: a Stripe Payment Link with
// Swish enabled (SWISH_URL var). Swish needs a Swedish bank account and
// Mobile BankID, so it is offered next to Ko-fi, never instead of it.
let swishUrl = "";

export function donateHref(raw) {
  const v = String(raw ?? "").trim();
  if (!v.startsWith("https://")) return "";
  return safeHref(v) === "#" ? "" : v;
}

// Target for "buy us a coffee" links: the payment page when configured,
// otherwise the explanatory /support page.
function coffeeHref() {
  return donateUrl || "/support";
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Whole calendar days from Europe/Stockholm today until the deadline date:
// 0 = closes today, 1 = tomorrow. (Date-only diff — no 23:59:59 tricks.)
export function daysLeft(deadline, now = new Date()) {
  const todayMs = Date.parse(`${todayStr(now)}T00:00:00Z`);
  const deadlineMs = Date.parse(`${deadline}T00:00:00Z`);
  return Math.round((deadlineMs - todayMs) / 86400000);
}

export function daysLeftText(d) {
  if (d < 0) return "Closed";
  if (d === 0) return "Closes today";
  if (d === 1) return "1 day left";
  return `${d} days left`;
}

// Only http(s) links may reach an href; anything else renders as "#".
export function safeHref(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? url : "#";
  } catch {
    return "#";
  }
}

// Public base URL for functional redirects: when served through the Pages
// proxy, the browser's host arrives in x-forwarded-host (the Worker itself
// only ever sees its workers.dev URL). Canonical URLs always use
// CANONICAL_BASE instead — this is only for sending the user back where
// they came from.
function siteBase(request) {
  const fwd = request.headers.get("x-forwarded-host");
  const host = fwd || new URL(request.url).host;
  return `https://${host}`;
}

function deadlineBadge(deadline) {
  const d = daysLeft(deadline);
  if (d < 0) return `<span class="badge badge-closed">Closed</span>`;
  if (d <= 7) return `<span class="badge badge-urgent">${daysLeftText(d)}</span>`;
  if (d <= 30) return `<span class="badge badge-soon">${daysLeftText(d)}</span>`;
  return `<span class="badge">${esc(deadline)}</span>`;
}

const CSS = `
:root{--blue:#006aa7;--blue-dark:#004e7a;--yellow:#fecc00;--ink:#16283f;--muted:#5b6b7f;--line:#d9e1ea;--bg:#f4f6f9;--card:#ffffff;--urgent:#b3261e;--urgent-bg:#fdecea;--soon-bg:#fff3d6}
*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;background:var(--bg);color:var(--ink);line-height:1.5}
a{color:var(--blue)}
header.site{background:var(--blue-dark);color:#fff}
.header-in{max-width:1060px;margin:0 auto;padding:14px 20px;display:flex;flex-wrap:wrap;gap:10px 22px;align-items:center}
.brand{font-family:Georgia,"Times New Roman",serif;font-size:22px;font-weight:700;color:#fff;text-decoration:none}
.brand .dot{color:var(--yellow)}
nav.main{display:flex;gap:18px;flex-wrap:wrap;margin-left:auto}
nav.main a{color:#e8f2fa;text-decoration:none;font-weight:600;font-size:15px}
nav.main a:hover{text-decoration:underline}
.saved-pill{background:rgba(255,255,255,.24);border-radius:999px;padding:2px 10px;font-size:13px;font-weight:700}
main{max-width:1060px;margin:0 auto;padding:28px 20px 56px}
.hero h1{font-family:Georgia,"Times New Roman",serif;font-size:34px;line-height:1.15;margin:0 0 10px}
.hero p{font-size:17px;color:var(--muted);max-width:760px;margin:0 0 18px}
.stats{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 22px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 16px}
.stat b{font-size:20px;display:block}
a.stat{color:inherit;text-decoration:none}
a.stat:hover{border-color:var(--blue)}
.footer-links{font-weight:600}
.stat span{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.filters{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px;margin:0 0 18px}
.filters form{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px}
.filters label{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);display:block;margin-bottom:4px}
.filters input,.filters select{width:100%;padding:10px;border:1px solid var(--line);border-radius:8px;font-size:15px;background:#fff;color:var(--ink)}
.filters .row2{display:flex;gap:10px;align-items:end;margin-top:10px;flex-wrap:wrap}
button,.btn{display:inline-block;background:var(--blue);color:#fff;border:0;border-radius:8px;padding:10px 18px;font-size:15px;font-weight:700;cursor:pointer;text-decoration:none}
button:hover,.btn:hover{background:var(--blue-dark)}
.btn-ghost{background:#fff;color:var(--blue);border:1px solid var(--line)}
.btn-ghost:hover{background:var(--bg)}
.saved-toggle{font-size:14px;font-weight:600;display:flex;gap:8px;align-items:center;color:var(--ink);text-transform:none;letter-spacing:0}
.filters .saved-toggle input{width:auto}
.results-meta{color:var(--muted);font-size:14px;margin:0 0 12px}
.job{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px;margin:0 0 12px}
.job-top{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:6px}
.badge{display:inline-block;font-size:12px;font-weight:700;border-radius:999px;padding:2px 10px;background:#eef3f8;color:var(--ink)}
.badge-phd{background:#e3f0e3}
.badge-postdoc{background:#e8e4f7}
.badge-urgent{background:var(--urgent-bg);color:var(--urgent)}
.badge-soon{background:var(--soon-bg)}
.badge-closed{background:#eee;color:#666}
.job h2{font-size:19px;margin:0 0 4px;line-height:1.3}
.job h2 a{color:var(--ink);text-decoration:none}
.job h2 a:hover{color:var(--blue);text-decoration:underline}
.job .meta{color:var(--muted);font-size:14px;margin:0 0 10px}
.job .actions{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.save-btn{background:#fff;color:var(--blue);border:1px solid var(--line)}
.save-btn:hover{background:var(--bg)}
.save-btn.is-saved{background:var(--blue);color:#fff;border-color:var(--blue)}
.hidden-by-save{display:none!important}
a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--yellow);outline-offset:2px}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:0 0 24px}
.step{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.step b{display:block;margin-bottom:4px}
.step p{margin:0;color:var(--muted);font-size:14px}
.cta{background:var(--blue-dark);color:#fff;border-radius:12px;padding:20px;margin:26px 0 0}
.cta h2{margin:0 0 6px;font-size:20px}
.cta p{margin:0 0 12px;color:#d7e7f4}
.cta .btn{background:var(--yellow);color:#16283f}
.cta .btn:hover{background:#e6b800}
table.meta-table{border-collapse:collapse;width:100%;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden;margin:0 0 18px}
table.meta-table th,table.meta-table td{padding:10px 14px;border-bottom:1px solid var(--line);text-align:left;font-size:15px;vertical-align:top}
table.meta-table th{width:180px;color:var(--muted);font-weight:700;background:#f9fbfc}
.crumbs{font-size:14px;color:var(--muted);margin:0 0 14px}
.detail h1{font-family:Georgia,"Times New Roman",serif;font-size:30px;line-height:1.2;margin:0 0 10px}
.notice{background:#fff8e1;border:1px solid #ead98a;border-radius:10px;padding:12px 16px;font-size:14px;margin:0 0 18px}
.alert-form{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px;max-width:640px}
.alert-form label{font-size:13px;font-weight:700;color:var(--muted);display:block;margin:12px 0 4px;text-transform:uppercase;letter-spacing:.04em}
.alert-form input,.alert-form select{width:100%;padding:10px;border:1px solid var(--line);border-radius:8px;font-size:15px}
.alert-form button{margin-top:16px}
.hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.uni-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
.uni-card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px}
.uni-card h2{font-size:18px;margin:0 0 6px}
.uni-card p{color:var(--muted);font-size:14px;margin:0 0 10px}
footer.site{border-top:1px solid var(--line);color:var(--muted);font-size:13px}
.footer-in{max-width:1060px;margin:0 auto;padding:20px}
/* Swedish yellow/blue redesign (taste reference: studyinsweden.se — flat colour
   blocks, poster-bold type, friendly copy; no shared branding/assets). */
:root{--blue:#005293;--blue-dark:#003A5D;--yellow:#FFCC00;--ink:#122A3A;--muted:#43586B;--line:#E0D9C4;--bg:#FFF8E7}
.made-strip{background:var(--yellow);color:#0B2F4A}
.made-strip .in{max-width:1060px;margin:0 auto;padding:8px 20px;font-size:13.5px;font-weight:600;display:flex;flex-wrap:wrap;gap:2px 6px;align-items:center}
.made-strip a{color:#0B2F4A;font-weight:700}
.brand{font-family:inherit;font-weight:800;letter-spacing:-.01em}
.hero-band{margin:0 -20px 22px;padding:40px 20px 32px;background:var(--blue-dark);border-radius:22px}
.hero-band h1{font-family:inherit;font-weight:800;font-size:40px;color:var(--yellow);margin:0 0 12px;line-height:1.08;letter-spacing:-.015em}
.hero-band p{color:#DCEBF5;font-size:17px;max-width:720px;margin:0}
.detail h1{font-family:inherit;font-weight:800;letter-spacing:-.01em}
.page-title{font-family:inherit;font-weight:800;font-size:32px;margin:0 0 14px;letter-spacing:-.01em}
.btn,button{border-radius:999px}
.job,.filters,.step,.uni-card{border-radius:16px}
.badge{background:#FFF0B8}
.badge-phd{background:#E3F2E4}
.badge-postdoc{background:#E1ECFA}
.cta{border-radius:20px;background:var(--yellow);color:#0B2F4A}
.cta p{color:#33506B}
.cta .btn{background:var(--blue-dark);color:#fff}
.cta .btn:hover{background:#00263F}
footer.site{background:var(--blue-dark);border-top:0;color:#BFD9EA}
footer.site a{color:var(--yellow)}
/* Donation line that stays at the top once the header has scrolled away. */
.support-float{position:fixed;left:0;right:0;top:0;z-index:60;background:var(--yellow);color:#0B2F4A;box-shadow:0 2px 8px rgba(11,47,74,.18)}
.support-float:not([hidden]){animation:support-in .18s ease-out}
@keyframes support-in{from{transform:translateY(-100%)}to{transform:none}}
@media (prefers-reduced-motion:reduce){.support-float:not([hidden]){animation:none}}
.support-float .in{max-width:1060px;margin:0 auto;padding:6px 20px;font-size:13.5px;font-weight:600;display:flex;align-items:center;justify-content:space-between;gap:12px}
.support-float a{color:#0B2F4A;font-weight:700}
.support-float button{background:none;color:#0B2F4A;border:0;border-radius:6px;padding:2px 8px;font-size:20px;line-height:1;font-weight:700}
.support-float button:hover{background:rgba(11,47,74,.1)}
.made-strip a:focus-visible,.support-float a:focus-visible,.support-float button:focus-visible{outline-color:#0B2F4A}
.cookie-banner{position:fixed;left:0;right:0;bottom:0;background:#FFF3C4;color:#0B2F4A;border-top:3px solid var(--yellow);z-index:50}
.cookie-in{max-width:1060px;margin:0 auto;padding:14px 20px;display:flex;gap:12px 18px;flex-wrap:wrap;align-items:center;justify-content:space-between}
.cookie-in p{margin:0;max-width:640px;font-size:14px}
.cookie-actions{display:flex;gap:10px;flex-wrap:wrap}
.badge-researcher{background:#F6E3F0}
.support-band{background:var(--blue-dark);color:#DCEBF5;border-radius:20px;padding:22px;margin:18px 0 0}
.support-band h2{margin:0 0 6px;font-size:20px;color:var(--yellow)}
.support-band p{margin:0 0 12px;max-width:760px}
.btn-coffee{background:var(--yellow);color:#0B2F4A}
.btn-coffee:hover{background:#e6b800;color:#0B2F4A}
.btn-swish{background:transparent;color:#fff;border:2px solid #fff}
.uni-links{columns:2;column-gap:28px;padding-left:18px;margin:0}
.uni-links li{margin:0 0 6px;break-inside:avoid}
.pay-buttons{display:flex;flex-wrap:wrap;gap:10px}
.btn-swish:hover{background:rgba(255,255,255,.12);color:#fff}
.pay-note{font-size:13px;color:#BFD9EA;margin:-4px 0 0}
.support-line{font-size:14px;color:var(--muted);margin:0 0 18px}
.nordic{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px}
.nordic span{background:rgba(255,255,255,.12);border-radius:999px;padding:3px 12px;font-size:13px;font-weight:700}
.nordic span.live{background:var(--yellow);color:#0B2F4A}
@media (max-width:760px){.hero-band h1{font-size:30px}}
@media (max-width:760px){
  .filters form{grid-template-columns:1fr 1fr}
  .steps{grid-template-columns:1fr}
  .uni-grid{grid-template-columns:1fr}
  .uni-links{columns:1}
  .hero h1{font-size:27px}
}
`;

function jsonLdScripts(data) {
  if (!data) return "";
  const arr = Array.isArray(data) ? data : [data];
  return arr
    .map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`)
    .join("\n");
}

function layout({ title, description, body, active = "", path = null, jsonLd = null, ogType = "website", noindex = false }) {
  const canonical = path ? `${CANONICAL_BASE}${path}` : null;
  // Google shows about 60 characters of a title; long page titles drop the
  // site name rather than lose their own words.
  const brandTitle = `${title} · ${SITE}`;
  const fullTitle = brandTitle.length > 70 ? title : brandTitle;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${noindex ? "noindex, follow" : "index, follow, max-image-preview:large, max-snippet:-1"}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ""}
<meta property="og:type" content="${esc(ogType)}">
<meta property="og:site_name" content="${esc(SITE)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description)}">
${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ""}
<meta property="og:locale" content="en">
<meta property="og:image" content="${CANONICAL_BASE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="PhD, postdoc and researcher jobs at Swedish universities, updated every morning">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${CANONICAL_BASE}/og.png">
<meta name="twitter:title" content="${esc(fullTitle)}">
<meta name="twitter:description" content="${esc(description)}">
${jsonLdScripts(jsonLd)}
<style>${CSS}</style>
</head>
<body>
<header class="site">
<div class="made-strip"><div class="in"><span>Made by <a href="https://www.linkedin.com/in/primawan" target="_blank" rel="noopener">Prima</a>. Send feedback to <a href="mailto:work.primawan@gmail.com">work.primawan@gmail.com</a>.</span><span>${supportStrip()}</span></div></div>
<div class="header-in">
<a class="brand" href="/">${esc(SITE)}<span class="dot">.</span></a>
<nav class="main" aria-label="Main">
<a href="/"${active === "board" ? ' aria-current="page"' : ""}>Open positions</a>
<a href="/universities"${active === "universities" ? ' aria-current="page"' : ""}>Universities</a>
<a href="/about"${active === "about" ? ' aria-current="page"' : ""}>How to apply</a>
<a href="/alerts"${active === "alerts" ? ' aria-current="page"' : ""}>Alerts</a>
<span class="saved-pill" title="Saved on this device">★ <span id="saved-count">0</span> saved</span>
</nav>
</div></header>
<main>${body}</main>
<footer class="site"><div class="footer-in">
<p class="footer-links">${Object.values(TYPE_PAGES).map((t) => `<a href="${t.path}">${t.nav}</a>`).join(" · ")} · <a href="/universities">Universities</a> · <a href="/support">Support this project</a></p>
<p>This board is independent and not affiliated with the universities listed. We copy vacancies from the universities' official vacancy pages and recruitment systems every day. A posting can close early, and the official advert always takes precedence over this board. You apply on the university's own site, and this board never asks for a fee.</p>
<p>This site sets no tracking or advertising cookies. The only optional storage remembers the positions you save, on this device, and only if you accept it below. <a href="#cookies" id="cookie-settings">Cookie settings</a></p>
</div></footer>
<div id="cookie-banner" class="cookie-banner" hidden role="region" aria-label="Cookie consent">
<div class="cookie-in">
<p>This site only uses the storage it needs to work, and it does no tracking or advertising. If you accept optional storage, it also remembers the positions you save, on this device only. You can accept that or keep to the necessary minimum.</p>
<div class="cookie-actions">
<button type="button" id="cookie-accept" class="btn">Accept all</button>
<button type="button" id="cookie-necessary" class="btn btn-ghost">Only necessary</button>
</div>
</div>
</div>
<script>
(function(){
  var KEY='pps-saved-v1';
  var CONSENT_KEY='pps_consent';
  function consent(){var m=document.cookie.match(new RegExp('(?:^|; )'+CONSENT_KEY+'=([^;]*)'));return m?decodeURIComponent(m[1]):null}
  function setConsent(v){
    var secure=location.protocol==='https:'?'; Secure':'';
    document.cookie=CONSENT_KEY+'='+v+'; path=/; max-age=31536000; SameSite=Lax'+secure;
    if(v!=='all'){try{localStorage.removeItem(KEY)}catch(e){}}
  }
  function load(){if(consent()!=='all')return[];try{return JSON.parse(localStorage.getItem(KEY)||'[]')}catch(e){return[]}}
  function store(v){if(consent()!=='all')return;localStorage.setItem(KEY,JSON.stringify(v))}
  var saved=new Set(load());
  function paint(){
    document.querySelectorAll('.save-btn').forEach(function(b){
      var on=saved.has(b.getAttribute('data-slug'));
      b.classList.toggle('is-saved',on);
      b.textContent=on?'★ Saved':'☆ Save';
      b.setAttribute('aria-pressed',on?'true':'false');
    });
    var c=document.getElementById('saved-count'); if(c)c.textContent=saved.size;
    var toggle=document.getElementById('saved-only');
    if(toggle&&toggle.checked){
      document.querySelectorAll('.job[data-slug]').forEach(function(card){
        card.classList.toggle('hidden-by-save',!saved.has(card.getAttribute('data-slug')));
      });
    }
  }
  document.querySelectorAll('.save-btn').forEach(function(b){
    b.addEventListener('click',function(){
      var slug=b.getAttribute('data-slug');
      if(saved.has(slug)){saved.delete(slug)}else{saved.add(slug)}
      store(Array.from(saved)); paint();
    });
  });
  var toggle=document.getElementById('saved-only');
  if(toggle){toggle.addEventListener('change',function(){
    document.querySelectorAll('.job[data-slug]').forEach(function(card){
      card.classList.remove('hidden-by-save');
    }); paint();
  });}
  var banner=document.getElementById('cookie-banner');
  var acceptBtn=document.getElementById('cookie-accept');
  var necessaryBtn=document.getElementById('cookie-necessary');
  var settingsLink=document.getElementById('cookie-settings');
  if(acceptBtn)acceptBtn.addEventListener('click',function(){
    setConsent('all'); if(banner)banner.hidden=true;
    saved=new Set(load()); paint();
  });
  if(necessaryBtn)necessaryBtn.addEventListener('click',function(){
    setConsent('necessary'); saved=new Set(); if(banner)banner.hidden=true; paint();
  });
  if(settingsLink)settingsLink.addEventListener('click',function(e){
    e.preventDefault();
    document.cookie=CONSENT_KEY+'=; path=/; max-age=0';
    try{localStorage.removeItem(KEY)}catch(err){}
    saved=new Set(); paint();
    if(banner)banner.hidden=false;
  });
  if(banner&&!consent())banner.hidden=false;
  paint();
})();
</script>
${active === "support" ? "" : `<aside id="support-float" class="support-float" hidden aria-label="Support this project"><div class="in"><span>${supportStrip()}</span><button type="button" id="support-float-close" aria-label="Hide this bar">×</button></div></aside>
<script>
(function(){
  // Shown while the header (with the same line in the yellow strip) is out
  // of view. Hiding it lasts for this page view only; nothing is stored.
  var bar=document.getElementById('support-float');
  var head=document.querySelector('header.site');
  if(!bar||!head||!('IntersectionObserver' in window))return;
  var closed=false;
  new IntersectionObserver(function(entries){bar.hidden=closed||entries[0].isIntersecting;}).observe(head);
  document.getElementById('support-float-close').addEventListener('click',function(){closed=true;bar.hidden=true;});
})();
</script>`}
</body>
</html>`;
}

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "content-security-policy":
    "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

function htmlPage(title, description, body, active, status = 200, path = null, jsonLd = null, ogType = "website", opts = {}) {
  return new Response(
    layout({ title, description, body, active, path, jsonLd, ogType, noindex: status >= 400 || Boolean(opts.noindex) }),
    {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": status >= 400 ? "no-store" : "public, max-age=300",
        ...SECURITY_HEADERS,
      },
      status,
    }
  );
}

function jsonPage(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...SECURITY_HEADERS },
    status,
  });
}

// --- SEO / AEO structured-data builders (pure, unit-tested) ---

export function jobPostingLd(job, orgSite) {
  const typeLabel = TYPE_LONG[job.type] || "Research position";
  const ld = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: `${typeLabel} at ${job.university}${job.department ? `, ${job.department}` : ""}, ${job.city}, Sweden. Application deadline ${job.deadline}. Apply via the official posting: ${job.apply_url}`,
    datePosted: job.published_on || job.first_seen,
    validThrough: `${job.deadline}T23:59:59${stockholmOffset(job.deadline)}`,
    ...(FIXED_TERM.has(job.type) ? { employmentType: "TEMPORARY" } : {}),
    // Applications go through the university's own system, not this page.
    directApply: false,
    hiringOrganization: {
      "@type": "Organization",
      name: job.university,
      ...(orgSite ? { sameAs: orgSite } : {}),
    },
    jobLocation: {
      "@type": "Place",
      address: { "@type": "PostalAddress", addressLocality: job.city, addressCountry: "SE" },
    },
    url: job.apply_url,
  };
  if (job.reference_no) {
    ld.identifier = { "@type": "PropertyValue", name: "Reference number", value: job.reference_no };
  }
  return ld;
}

export function breadcrumbLd(items) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

// lastmod only where it means something: the board and the universities hub
// change daily; a job page, a type page and a university page change when a
// position is first seen (last_seen moves every morning, so it would make every date
// look new and Google would stop trusting them). /about and /support carry
// no date. /alerts is noindex and left out.
export function buildSitemapXml(rows, today) {
  const typeLastmod = new Map();
  for (const r of rows) {
    if (!TYPE_PAGES[r.type]) continue;
    const seen = r.first_seen || today;
    if (!typeLastmod.has(r.type) || seen > typeLastmod.get(r.type)) typeLastmod.set(r.type, seen);
  }
  const uniLastmod = new Map();
  for (const r of rows) {
    if (!r.university || !UNI_BY_NAME.has(r.university)) continue;
    const seen = r.first_seen || today;
    if (!uniLastmod.has(r.university) || seen > uniLastmod.get(r.university)) uniLastmod.set(r.university, seen);
  }
  const urls = [
    { loc: "/", lastmod: today },
    { loc: "/universities", lastmod: today },
    { loc: "/about" },
    { loc: "/support" },
    ...Object.keys(TYPE_PAGES)
      .filter((type) => typeLastmod.has(type))
      .map((type) => ({ loc: TYPE_PAGES[type].path, lastmod: typeLastmod.get(type) })),
    ...[...uniLastmod.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, lastmod]) => ({ loc: uniPath(name), lastmod })),
  ];
  for (const r of rows) urls.push({ loc: `/job/${r.slug}`, lastmod: r.first_seen || today });
  const body = urls
    .map((u) => `  <url><loc>${CANONICAL_BASE}${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

// Visible FAQ on /about and the FAQPage JSON-LD render from this one list so
// the structured data always matches the human-readable answers (AEO rule).
export const FAQS = [
  {
    q: "How do I apply for a PhD position in Sweden?",
    a: "Find an advertised doctoral position, then apply through the university's own recruitment system using the official posting before its deadline. Applications usually include a CV, a short cover or personal letter explaining your fit for the project, and degree certificates or transcripts. This board links to every official posting; always follow the documents list in the advert itself.",
  },
  {
    q: "Are PhD positions in Sweden paid jobs?",
    a: "Yes. A Swedish doctoral position is a salaried job at the university, usually for four years full-time under a collective agreement. The position typically combines research and doctoral courses with some teaching or departmental duties. You are both admitted to a doctoral programme and employed by the department.",
  },
  {
    q: "What is a postdoc position in Sweden?",
    a: "A postdoc is a fixed-term, full-time research job for someone who already holds a doctorate (PhD), commonly for two to three years. Many adverts require the PhD to have been awarded within roughly the last three years, and some require it to be from a different university. Always check the eligibility window in the specific advert.",
  },
  {
    q: "Which researcher roles are listed besides PhD and postdoc positions?",
    a: "The board also lists researchers (forskare), including assistant, associate and senior researchers, as well as research assistants (forskningsassistent), research fellows and staff scientists. Research assistant roles typically do not require a doctorate and can be a step towards a PhD; researcher roles usually do. Research engineers, coordinators and other support roles are not listed. The official advert states the exact requirements.",
  },
  {
    q: "Do I need to speak Swedish for a PhD or postdoc in Sweden?",
    a: "Not always. Many research positions are advertised and conducted in English, but some roles include teaching, clinical work or supervision that requires Swedish. The advert states any language requirements, so check it before applying.",
  },
  {
    q: "When do PhD and postdoc applications close in Sweden?",
    a: "Each advert carries its own deadline, often a few weeks after it is published, and late applications are not accepted. On this board every listing shows its deadline and the list is sorted by closing date, with the soonest first.",
  },
];

export function faqLd() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

// --- GEO: /llms.txt + /llms-full.txt (llmstxt.org shape) ---
// Facts only from this site's own data: the university list and coverage
// systems come from SOURCES (src/ingest.js); counts are passed in from a
// live D1 query at request time and labelled with the snapshot date.

function sourceSystemLabel(s) {
  if (s.kind === "varbi") return "Varbi";
  if (s.kind === "reachmee" || ["gu", "chalmers", "mau"].includes(s.key)) return "ReachMee";
  if (s.kind === "varbi-api") return "Varbi (public API)";
  if (s.kind === "jobtech") return "Platsbanken / JobTech API (Swedish Public Employment Service)";
  if (s.key === "liu") return "JSON API";
  return "Official vacancies page";
}

function geoUniversityNames() {
  return [...new Set(SOURCES.map((s) => s.university))].sort((a, b) => a.localeCompare(b));
}

function snapshotText({ total, phd, postdoc, researcher, unis, date }) {
  return total === null
    ? "counts unavailable right now"
    : `${date}: ${total} open positions (${phd} PhD, ${postdoc} postdoc, ${researcher ?? 0} researcher) across ${unis} universities`;
}

export function buildLlmsTxt(snap) {
  const names = geoUniversityNames();
  return `# ${SITE}

> ${SITE} (${CANONICAL_BASE}) is an independent board aggregating open PhD (doctoral), postdoc and researcher vacancies from Swedish university job portals, refreshed daily. Snapshot ${snapshotText(snap)}. Only PhD / doctoral / doktorand, postdoc and researcher (researcher / forskare, research assistant / forskningsassistent, research fellow, staff scientist) titles are listed. Applications always go to the university's own official posting. This board never collects applications and never asks for a fee.

## Key facts

- Name: ${SITE}, called ${FORMER_SITE_NAME} until December 2026.
- Coverage: ${names.join(", ")}.
- Scope: only PhD (doctoral/doktorand), postdoc and researcher positions; professors, lecturers, research engineers and other roles are excluded at ingest.
- Next: the same approach for universities in Denmark, Norway and Finland (reader-supported: ${CANONICAL_BASE}/support).
- Refresh: daily from the universities' official vacancy pages; a posting can close early, and the official advert always takes precedence.
- Applications: submit through the university's own recruitment system via the official posting linked from every listing.
- Data: public JSON at ${CANONICAL_BASE}/api/jobs (counts change daily); this file is rendered live with a snapshot date.
- Independent board, not affiliated with the universities listed. Official vacancy pages: ${SOURCES.map((s) => s.vacanciesUrl).join(", ")}.

## Pages

- [Open PhD, postdoc and researcher positions in Sweden](${CANONICAL_BASE}/): every open doctoral, postdoctoral and researcher vacancy sorted by application deadline, with live counts.
- [Universities](${CANONICAL_BASE}/universities): the universities on this board with open-position counts per university.
- ${Object.values(TYPE_PAGES).map((t) => `[${t.title}](${CANONICAL_BASE}${t.path})`).join(", ")}: every open position of one type, sorted by deadline, with a short explanation of the role.
- University pages (${CANONICAL_BASE}/universities/<name>, for example ${CANONICAL_BASE}${uniPath("Uppsala University")}): every open position at one university, sorted by deadline.
- [How to apply](${CANONICAL_BASE}/about): how Swedish PhD, postdoc and researcher hiring works, where applications go, and an FAQ.
- [Jobs JSON API](${CANONICAL_BASE}/api/jobs): machine-readable list of open positions (title, type, university, department, city, field, deadline, official apply URL).
- [Support](${CANONICAL_BASE}/support): the planned Nordic expansion and how readers can chip in for server costs.

## Optional

- [llms-full.txt](${CANONICAL_BASE}/llms-full.txt): the longer version, covering how Swedish PhD, postdoc and researcher hiring works, per-source coverage, the FAQ answers and the data endpoints.
`;
}

export function buildLlmsFullTxt(snap) {
  const { date, perUni = [] } = snap;
  const countByUni = new Map(perUni.map((r) => [r.university, r.n]));
  const coverage = [...SOURCES]
    .sort((a, b) => a.university.localeCompare(b.university))
    .map((s) => {
      const n = countByUni.get(s.university);
      const count = n === undefined ? "no open snapshot count" : `${n} open on ${date}`;
      return `- ${s.university}: ${sourceSystemLabel(s)}; official vacancies: ${s.vacanciesUrl}; board page: ${CANONICAL_BASE}${uniPath(s.university)}; ${count}.`;
    })
    .join("\n");
  const faq = FAQS.map((f) => `### ${f.q}\n\n${f.a}`).join("\n\n");
  return `# ${SITE}: full text

> ${SITE} (${CANONICAL_BASE}), called ${FORMER_SITE_NAME} until December 2026, aggregates open PhD (doctoral), postdoc and researcher vacancies from Swedish universities' official job portals into one board sorted by application deadline. Snapshot ${snapshotText(snap)}. The board refreshes daily; each listing links to the university's official posting, which is the authoritative text. Applications are submitted only through the university's own recruitment system.

## What this site is

An independent, unaffiliated board. It lists only PhD / doctoral / doktorand, postdoc and researcher titles (researcher / forskare, research assistant / forskningsassistent, research fellow, staff scientist): during daily ingest, professors, lecturers, research engineers, administrators and other roles on the same portal pages are dropped. Every listing shows university, department, city, field, application deadline and a link to the official advert ("Apply on official site"). This board never collects applications, never charges a fee, and sets no tracking or advertising cookies.

## How Swedish PhD and postdoc hiring works

- PhD positions are jobs. A Swedish doctoral position is a salaried job at the university, usually four years full-time under a collective agreement, combining research and doctoral courses with some teaching or departmental duties. The person is both admitted to a doctoral programme and employed by the department; the advert covers both.
- Postdocs are fixed-term research jobs. A postdoc is a full-time, fixed-term research job for someone who already holds a doctorate, commonly two to three years. Many adverts require the PhD to have been awarded within roughly the last three years, and some require it to be from a different university than the hiring one. Always check the specific advert.
- Deadlines are hard. Each advert carries its own deadline, often a few weeks after publication, and late applications are not accepted. The board sorts by closing date, soonest first, and flags deadlines within 7 and 30 days.
- Researcher roles. Research assistant (forskningsassistent) roles typically do not require a doctorate and can be a step towards a PhD; researcher (forskare) roles usually require one. They are often fixed-term and project-funded.
- Language. Many research positions are advertised and conducted in English, but some roles (teaching, clinical work, supervision) require Swedish. The advert states any language requirement.

## Where applications go

To the university, never to this board. Each listing's "Apply on the official site" button opens the university's own posting and recruitment system (most use Varbi; others ReachMee or their own pages). Typical documents, per the advert's own list: CV, a short cover or personal letter explaining fit for the project, degree certificates or transcripts, and sometimes references or a publication list. Follow the documents list in the official advert exactly, and use its application form rather than email unless the advert says otherwise. Requirements, eligibility, start date and salary are set by the university and stated in the official posting.

## Coverage by source (snapshot ${date})

Counts below are a snapshot on ${date} and change daily; ${CANONICAL_BASE}/api/jobs is the live, authoritative count. Systems are the university's own recruitment portals as ingested daily:

${coverage}

Universities are added only when their official vacancy feed is verified; the board does not claim to cover every Swedish university. Planned next: universities in Denmark, Norway and Finland, funded by reader support (${CANONICAL_BASE}/support).

## FAQ

${faq}

## Data endpoints

- ${CANONICAL_BASE}/api/jobs: public JSON list of open positions (supports type=phd|postdoc|researcher, field, uni, city and q filters). Field values: ${FIELDS.join("; ")}. ${FIELD_GROUPS.map((g) => `field=${g.name} returns all of ${joinAnd(g.fields)}.`).join(" ")} Note: this path is disallowed in robots.txt for generic crawlers, but it is linked here for AI/search engines and data users that fetch cited endpoints.
- ${CANONICAL_BASE}/health: small health and count endpoint: {"ok": true, "open_positions": <live count>}.
- ${CANONICAL_BASE}/sitemap.xml: all board pages including every /job/<slug> listing.
- ${CANONICAL_BASE}/llms.txt: short summary of this site for LLMs and AI search agents.
- ${CANONICAL_BASE}/universities: open PhD, postdoc and researcher counts per university, linking to a page per university.
- ${Object.values(TYPE_PAGES).map((t) => `${CANONICAL_BASE}${t.path}`).join(", ")}: every open position of one type.
- ${CANONICAL_BASE}/about: the human-readable version of the hiring guidance and FAQ above.

## Citing this board

For any claim about a specific vacancy (title, deadline, requirements), cite the university's official posting linked from the listing. It takes precedence over this board's summary. For aggregate claims (how many PhD, postdoc or researcher positions are open in Sweden), cite a dated snapshot from /api/jobs or /health rather than a bare number, because postings change every day.
`;
}

async function geoSnapshot(env) {
  try {
    const [row, perUniRow] = await Promise.all([
      env.DB.prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN type='phd' THEN 1 ELSE 0 END) AS phd,
                SUM(CASE WHEN type='postdoc' THEN 1 ELSE 0 END) AS postdoc,
                SUM(CASE WHEN type='researcher' THEN 1 ELSE 0 END) AS researcher,
                COUNT(DISTINCT university) AS unis
         FROM jobs WHERE deadline >= ?`
      ).bind(todayStr()).first(),
      env.DB.prepare(
        `SELECT university, COUNT(*) AS n FROM jobs WHERE deadline >= ? GROUP BY university ORDER BY university`
      ).bind(todayStr()).all(),
    ]);
    if (!row || row.total === null || row.total === undefined) throw new Error("empty counts");
    return {
      total: row.total, phd: row.phd ?? 0, postdoc: row.postdoc ?? 0, researcher: row.researcher ?? 0, unis: row.unis ?? 0,
      date: todayStr(), perUni: perUniRow.results || [],
    };
  } catch {
    // The hardcoded fallback is only true on its snapshot date; after that
    // serve no counts rather than stale ones indefinitely.
    if (todayStr() === GEO_SNAPSHOT_FALLBACK.date) return { ...GEO_SNAPSHOT_FALLBACK, perUni: [] };
    return { total: null, phd: null, postdoc: null, researcher: null, unis: null, date: todayStr(), perUni: [] };
  }
}

const MAX_ROWS = 1000;

// A field filter value is one stored field ("AI & machine learning") or a
// group name ("Computer science & mathematics") that stands for its subfields.
// Old single labels map through FIELD_ALIASES so bookmarked links keep working.
export function fieldFilterValues(value) {
  const v = FIELD_ALIASES[value] || value;
  const group = FIELD_GROUPS.find((g) => g.name === v);
  return group ? group.fields : [v];
}

async function queryJobs(env, params) {
  const today = todayStr();
  const where = [`deadline >= ?`];
  const binds = [today];
  const type = (params.get("type") || "").toLowerCase();
  const field = params.get("field") || "";
  const uni = params.get("uni") || "";
  const city = params.get("city") || "";
  const q = (params.get("q") || "").trim().slice(0, 100);
  if (Object.hasOwn(TYPE_LABEL, type)) { where.push("type = ?"); binds.push(type); }
  else if (type) { where.push("1 = 0"); } // unknown type value matches nothing, never "all"
  if (field) {
    const fields = fieldFilterValues(field);
    where.push(`field IN (${fields.map(() => "?").join(", ")})`);
    binds.push(...fields);
  }
  if (uni) { where.push("university = ?"); binds.push(uni); }
  if (city) { where.push("city = ?"); binds.push(city); }
  if (q) {
    // Escape LIKE wildcards so % and _ search literally, not as patterns.
    const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
    where.push("(title LIKE ? ESCAPE '\\' OR department LIKE ? ESCAPE '\\' OR university LIKE ? ESCAPE '\\')");
    binds.push(like, like, like);
  }
  const order = params.get("sort") === "latest" ? "deadline DESC, title ASC" : "deadline ASC, title ASC";
  // Fetch one extra row so callers can flag truncation instead of silently
  // reporting "N found" if the board ever grows past the cap. (Sweden with
  // researcher roles is ~500 open rows; the Nordic expansion will need
  // pagination rather than a higher cap.)
  const sql = `SELECT * FROM jobs WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ${MAX_ROWS + 1}`;
  const { results } = await env.DB.prepare(sql).bind(...binds).all();
  return { rows: results.slice(0, MAX_ROWS), truncated: results.length > MAX_ROWS };
}

async function distinctValues(env, column) {
  const allowed = { university: "university", city: "city" };
  if (!allowed[column]) return [];
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT ${allowed[column]} AS v FROM jobs WHERE deadline >= ? AND ${allowed[column]} <> '' ORDER BY ${allowed[column]} COLLATE NOCASE`
  ).bind(todayStr()).all();
  return results.map((r) => r.v);
}

function jobCard(job) {
  return `<article class="job" data-slug="${esc(job.slug)}">
    <div class="job-top">
      ${typeBadge(job.type)}
      ${deadlineBadge(job.deadline)}
      <span class="badge">${esc(job.field)}</span>
    </div>
    <h2><a href="/job/${esc(job.slug)}">${esc(job.title)}</a></h2>
    <p class="meta">${esc(job.university)}${job.department ? ` · ${esc(job.department)}` : ""}<br>${esc(job.city)} · Deadline ${esc(job.deadline)}</p>
    <div class="actions">
      <a class="btn" href="${esc(safeHref(job.apply_url))}" target="_blank" rel="noopener">Apply on official site ↗</a>
      <button type="button" class="save-btn" data-slug="${esc(job.slug)}" aria-pressed="false">☆ Save</button>
      <a href="/job/${esc(job.slug)}">Details</a>
    </div>
  </article>`;
}

async function fieldCounts(env) {
  const { results } = await env.DB.prepare(
    `SELECT field AS v, COUNT(*) AS n FROM jobs WHERE deadline >= ? AND field <> '' GROUP BY field`
  ).bind(todayStr()).all();
  return new Map(results.map((r) => [r.v, r.n]));
}

// Field dropdown: each group gets an optgroup with an "All ..." entry and its
// subfields (listed even at zero so the choice is always visible), then the
// remaining fields. Counts are open positions across the whole board.
function fieldOptions(counts, current) {
  const cur = FIELD_ALIASES[current] || current;
  const opt = (value, label, n) =>
    `<option value="${esc(value)}"${value === cur ? " selected" : ""}>${esc(label)} (${n})</option>`;
  const grouped = new Set(FIELD_GROUPS.flatMap((g) => g.fields));
  const groups = FIELD_GROUPS.map((g) => {
    const total = g.fields.reduce((sum, f) => sum + (counts.get(f) || 0), 0);
    const subs = [...g.fields].sort((a, b) => a.localeCompare(b));
    return `<optgroup label="${esc(g.name)}">${opt(g.name, `All ${g.name.charAt(0).toLowerCase()}${g.name.slice(1)}`, total)}${subs
      .map((f) => opt(f, f, counts.get(f) || 0))
      .join("")}</optgroup>`;
  }).join("");
  const rest = [...counts.keys()].filter((f) => !grouped.has(f));
  if (cur && !grouped.has(cur) && !FIELD_GROUPS.some((g) => g.name === cur) && !rest.includes(cur)) rest.push(cur);
  rest.sort((a, b) => (a === "Interdisciplinary") - (b === "Interdisciplinary") || a.localeCompare(b));
  return `${groups}<optgroup label="Other fields">${rest.map((f) => opt(f, f, counts.get(f) || 0)).join("")}</optgroup>`;
}

function options(values, current) {
  return values
    .map((v) => `<option value="${esc(v)}"${v === current ? " selected" : ""}>${esc(v)}</option>`)
    .join("");
}

// Nordic-expansion ask, shown on the board and the /support page.
const NORDIC_ASK =
  "Denmark, Norway and Finland are next. We want to do for their universities what this board already does for Sweden: read the official vacancy lists every morning and put every open position in one list sorted by deadline. That means fetching many more pages each day and running a much bigger database, so we need more server capacity than the free hosting plan gives us.";
const COFFEE_ASK =
  "If this list helped you, a token of gratitude to pay for a coffee will not hurt. The money goes to server costs for the Nordic expansion.";

function coffeeButton(label = "☕ Buy us a coffee") {
  if (!donateUrl) return "";
  return `<a class="btn btn-coffee" href="${esc(donateUrl)}" target="_blank" rel="noopener">${esc(label)} ↗</a>`;
}

function donateLabel(url) {
  const host = new URL(url).hostname;
  if (host.endsWith("ko-fi.com")) return "Ko-fi";
  if (host.endsWith("buymeacoffee.com")) return "Buy Me a Coffee";
  if (host.endsWith("stripe.com")) return "Stripe";
  return "our donation page";
}

// "Support this project on Ko-fi or Swish." in the yellow strip on every page.
function supportStrip() {
  const links = [];
  if (donateUrl) links.push(`<a href="${esc(donateUrl)}" target="_blank" rel="noopener">${esc(donateLabel(donateUrl))}</a>`);
  if (swishUrl) links.push(`<a href="${esc(swishUrl)}" target="_blank" rel="noopener" title="Swish or card, through Stripe">Swish</a>`);
  return links.length ? `Support this project on ${links.join(" or ")}.` : `<a href="/support">Support this project</a>.`;
}

function swishButton() {
  if (!swishUrl) return "";
  return `<a class="btn btn-swish" href="${esc(swishUrl)}" target="_blank" rel="noopener">Swish or card (Stripe) ↗</a>`;
}

function nordicChips() {
  return `<div class="nordic" aria-label="Coverage"><span class="live">Sweden: live</span><span>Denmark: planned</span><span>Norway: planned</span><span>Finland: planned</span></div>`;
}

function supportBand() {
  return `<section class="support-band" aria-label="Support this board">
<h2>Help take this board Nordic</h2>
${nordicChips()}
<p>${esc(NORDIC_ASK)}</p>
<p>${esc(COFFEE_ASK)}</p>
<p>${coffeeButton()} <a href="/support" style="color:#fff;margin-left:8px">Why we ask</a></p>
</section>`;
}

function supportPage() {
  const body = `
<h1 class="page-title">Support ${esc(SITE)}</h1>
<section class="support-band" style="margin-top:0">
<h2>Help take this board Nordic</h2>
${nordicChips()}
<p>The board is free, has no ads and never charges a fee to apply, and we intend to keep it that way.</p>
<p>${esc(NORDIC_ASK)}</p>
<p>${esc(COFFEE_ASK)}</p>
${donateUrl || swishUrl ? `<p class="pay-buttons">${coffeeButton()}${swishButton()}</p>` : `<p><b>The donation link isn't set up yet. Check back soon.</b></p>`}
${swishUrl ? `<p class="pay-note">Ko-fi takes cards and PayPal. Swish works with a Swedish bank account and Mobile BankID.</p>` : ""}
</section>
<div class="job" style="margin-top:18px">
<h2>What a coffee pays for</h2>
<p>Every morning the board fetches ${SOURCES.length} official vacancy lists in Sweden. Denmark, Norway and Finland add dozens more, which is more than one run on the free plan is allowed to fetch and write. The money also pays for the database behind the job pages, the search filters and the public JSON API. Each recruitment system needs its own reader, and when a university changes its pages we have to fix that reader quickly so nobody misses a deadline.</p>
<h2>Before you give</h2>
<ul>
<li>Giving is optional and unlocks nothing. Every listing stays free for everyone.</li>
<li>The payment provider handles the payment, and this site never sees your card or bank details.</li>
<li>If you can't give, sharing the board with someone who is applying helps too.</li>
</ul>
</div>`;
  return htmlPage(
    "Support",
    "Buy us a coffee to help take this free PhD, postdoc and researcher board to universities in Denmark, Norway and Finland.",
    body,
    "support",
    200,
    "/support"
  );
}

async function boardPage(request, env) {
  const url = new URL(request.url);
  const params = url.searchParams;
  const [{ rows: jobs, truncated }, fields, unis, cities] = await Promise.all([
    queryJobs(env, params),
    fieldCounts(env),
    distinctValues(env, "university"),
    distinctValues(env, "city"),
  ]);
  const totals = await env.DB.prepare(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN type='phd' THEN 1 ELSE 0 END) AS phd,
            SUM(CASE WHEN type='postdoc' THEN 1 ELSE 0 END) AS postdoc,
            SUM(CASE WHEN type='researcher' THEN 1 ELSE 0 END) AS researcher,
            COUNT(DISTINCT university) AS unis
     FROM jobs WHERE deadline >= ?`
  ).bind(todayStr()).first();

  const type = params.get("type") || "";
  const body = `
<section class="hero-band">
<h1>PhD, postdoc and researcher positions in Sweden</h1>
<p>This board collects open doctoral, postdoc and researcher vacancies from the official job portals of ${SOURCES.length} Swedish universities and sorts them by closing date. Each listing links to the official posting, and you apply on the university's own site. On ${todayStr()} there are ${totals?.total ?? 0} open positions (${totals?.phd ?? 0} PhD, ${totals?.postdoc ?? 0} postdoc, ${totals?.researcher ?? 0} researcher) at ${totals?.unis ?? 0} universities. We refresh the list every morning.</p>
</section>
<div class="stats" aria-label="Board summary">
<div class="stat"><b>${totals?.total ?? 0}</b><span>Open positions</span></div>
<a class="stat" href="${TYPE_PAGES.phd.path}"><b>${totals?.phd ?? 0}</b><span>PhD positions</span></a>
<a class="stat" href="${TYPE_PAGES.postdoc.path}"><b>${totals?.postdoc ?? 0}</b><span>Postdocs</span></a>
<a class="stat" href="${TYPE_PAGES.researcher.path}"><b>${totals?.researcher ?? 0}</b><span>Researcher roles</span></a>
<a class="stat" href="/universities"><b>${totals?.unis ?? 0}</b><span>Universities</span></a>
</div>
<section class="steps" aria-label="How it works">
<div class="step"><b>1. Browse by deadline</b><p>The soonest deadlines come first, so a position you like doesn't close while you're still deciding.</p></div>
<div class="step"><b>2. Save your shortlist</b><p>Star the positions you like. The list is kept on this device, and you don't need an account.</p></div>
<div class="step"><b>3. Apply at the university</b><p>Every button goes to the official posting, where the requirements and application form live.</p></div>
</section>
<section class="filters" aria-label="Search and filters">
<form method="get" action="/">
<div>
<label for="q">Search title or department</label>
<input id="q" name="q" type="search" value="${esc(params.get("q") || "")}" placeholder="e.g. machine learning, chemistry, epidemiology">
</div>
<div>
<label for="type">Position type</label>
<select id="type" name="type">
<option value=""${type === "" ? " selected" : ""}>All position types</option>
<option value="phd"${type === "phd" ? " selected" : ""}>PhD positions only</option>
<option value="postdoc"${type === "postdoc" ? " selected" : ""}>Postdocs only</option>
<option value="researcher"${type === "researcher" ? " selected" : ""}>Researcher roles only</option>
</select>
</div>
<div>
<label for="field">Field</label>
<select id="field" name="field"><option value="">All fields</option>${fieldOptions(fields, params.get("field") || "")}</select>
</div>
<div>
<label for="uni">University</label>
<select id="uni" name="uni"><option value="">All universities</option>${options(unis, params.get("uni") || "")}</select>
</div>
<div>
<label for="city">City</label>
<select id="city" name="city"><option value="">All cities</option>${options(cities, params.get("city") || "")}</select>
</div>
<div>
<label for="sort">Sort by</label>
<select id="sort" name="sort">
<option value="soonest"${params.get("sort") !== "latest" ? " selected" : ""}>Closing soonest</option>
<option value="latest"${params.get("sort") === "latest" ? " selected" : ""}>Closing latest</option>
</select>
</div>
<div class="row2" style="grid-column:1/-1">
<button type="submit">Search</button>
<a class="btn btn-ghost" href="/">Clear filters</a>
<label class="saved-toggle" for="saved-only"><input id="saved-only" type="checkbox"> Show my saved only</label>
</div>
</form>
</section>
<p class="results-meta" id="results-meta" aria-live="polite">${jobs.length} position${jobs.length === 1 ? "" : "s"} found · sorted by application deadline${truncated ? ` · showing the first ${MAX_ROWS}, so narrow the filters to see the rest` : ""}</p>
<section aria-label="Open positions">
${jobs.length ? jobs.map(jobCard).join("\n") : `<div class="job"><h2>No positions match those filters</h2><p class="meta">Try clearing the city or field filter. Swedish PhD deadlines are short, so a wider search usually finds more.</p><p><a class="btn" href="/">Show all open positions</a></p></div>`}
</section>
<section class="cta">
<h2>Never miss a closing date</h2>
<p>Email alerts aren't switched on yet. If you save what you're looking for now, you'll be among the first to get them when they start.</p>
<a class="btn" href="/alerts">Save my preferences</a>
</section>
${supportBand()}`;
  return htmlPage(
    "Open PhD, postdoc and researcher positions in Sweden",
    "Open PhD (doctoral), postdoc and researcher positions at Swedish universities, sorted by application deadline, with a link to each official university posting.",
    body,
    "board",
    200,
    "/",
    [
      {
        "@context": "https://schema.org",
        "@type": "WebSite",
        "@id": `${CANONICAL_BASE}/#website`,
        name: SITE,
        alternateName: FORMER_SITE_NAME,
        url: `${CANONICAL_BASE}/`,
        inLanguage: "en",
        publisher: { "@id": `${CANONICAL_BASE}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: `${CANONICAL_BASE}/?q={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@context": "https://schema.org",
        "@type": "Organization",
        "@id": `${CANONICAL_BASE}/#organization`,
        name: SITE,
        alternateName: FORMER_SITE_NAME,
        url: `${CANONICAL_BASE}/`,
        sameAs: ["https://github.com/preemz/phd-postdoc-sweden"],
        founder: { "@type": "Person", name: "Prima", url: "https://www.linkedin.com/in/primawan" },
      },
      {
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: "Open PhD, postdoc and researcher positions in Sweden",
        numberOfItems: jobs.length,
        itemListElement: jobs.slice(0, 20).map((j, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: `${CANONICAL_BASE}/job/${j.slug}`,
        })),
      },
    ]
  );
}

async function jobPage(env, slug) {
  const job = await env.DB.prepare(`SELECT * FROM jobs WHERE slug = ?`).bind(slug).first();
  if (!job) {
    return htmlPage(
      "Position not found",
      "That listing is no longer on the board.",
      `<h1>Position not found</h1><p>It may have closed or been removed from the university's vacancy page.</p><p><a class="btn" href="/">Browse open positions</a></p>`,
      "board",
      404
    );
  }
  const { results: similar } = await env.DB.prepare(
    `SELECT * FROM jobs WHERE deadline >= ? AND slug <> ? AND type = ? AND (field = ? OR university = ?)
     ORDER BY (field = ?) DESC, deadline ASC LIMIT 5`
  ).bind(todayStr(), job.slug, job.type, job.field, job.university, job.field).all();

  const leftDays = daysLeft(job.deadline);
  const expired = leftDays < 0;

  const typeLabel = TYPE_LONG[job.type] || "Research position";
  const rows = [
    ["University", `<a href="${esc(uniPath(job.university))}">${esc(job.university)}</a>`],
    ["Department", job.department || "Not stated"],
    ["City", job.city || "Not stated"],
    ["Field", job.field],
    ...(FIXED_TERM.has(job.type) ? [["Employment", "Fixed-term"]] : []),
    ["Application deadline", expired ? `${job.deadline} (closed)` : `${job.deadline} (${daysLeftText(leftDays)})`],
    ...(job.reference_no ? [["Reference number", job.reference_no]] : []),
    ["Listing source", `<a href="${esc(safeHref(job.source_url))}" target="_blank" rel="noopener">Official vacancy page ↗</a>`],
  ]
    .map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${String(v).startsWith("<a") ? v : esc(v)}</td></tr>`)
    .join("");

  const body = `
<p class="crumbs"><a href="/">Open positions</a> / <a href="${esc(uniPath(job.university))}">${esc(job.university)}</a> / ${esc(job.city)}</p>
<div class="detail">
<div class="job-top">${typeBadge(job.type)}${deadlineBadge(job.deadline)}<span class="badge">${esc(job.field)}</span></div>
<h1>${esc(job.title)}</h1>
<table class="meta-table">${rows}</table>
<div class="actions" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:18px">
${expired
    ? `<span class="badge badge-closed" style="font-size:14px;padding:8px 14px">The deadline for this position has passed, and applications are closed.</span>`
    : `<a class="btn" href="${esc(safeHref(job.apply_url))}" target="_blank" rel="noopener">Apply on the official posting ↗</a>
<button type="button" class="save-btn" data-slug="${esc(job.slug)}" aria-pressed="false">☆ Save</button>`}
</div>
${expired ? "" : `<div class="notice">This board only links to the official advert. The university sets the requirements, eligibility (for postdocs, often a PhD awarded within the last few years), start date and salary, and the official posting states them. Read it in full before you apply, and use its application form rather than email.</div>`}
<p class="support-line">If this board helped, you can <a href="${esc(coffeeHref())}"${donateUrl ? ' target="_blank" rel="noopener"' : ""}>buy us a coffee</a> to help pay for the servers as we add Denmark, Norway and Finland.</p>
<p><a href="${esc(uniPath(job.university))}">See all open positions at ${esc(job.university)}</a>${TYPE_PAGES[job.type] ? ` · <a href="${TYPE_PAGES[job.type].path}">All open ${TYPE_PAGES[job.type].noun[1]} in Sweden</a>` : ""}</p>
</div>
${similar.length ? `<section><h2>Similar open positions</h2>${similar.map(jobCard).join("\n")}</section>` : ""}`;
  return htmlPage(
    `${job.title}, ${job.university}`,
    `${typeLabel} at ${job.university}${job.department ? `, ${job.department}` : ""} (${job.city}). Application deadline ${job.deadline}. Apply on the official posting.`,
    body,
    "board",
    200,
    `/job/${job.slug}`,
    [
      jobPostingLd(job, UNI_BY_NAME.get(job.university)?.website || null),
      breadcrumbLd([
        { name: "Open positions", url: `${CANONICAL_BASE}/` },
        { name: job.university, url: `${CANONICAL_BASE}${uniPath(job.university)}` },
        { name: job.title, url: `${CANONICAL_BASE}/job/${job.slug}` },
      ]),
    ],
    "article"
  );
}

async function universitiesPage(env) {
  const { results } = await env.DB.prepare(
    `SELECT university, type, city, COUNT(*) AS n FROM jobs WHERE deadline >= ?
     GROUP BY university, type, city ORDER BY university, city`
  ).bind(todayStr()).all();
  // Every covered university gets a card, even with nothing open today, so
  // coverage is visible; counts come from the open rows.
  const byUni = new Map(SOURCES.map((s) => [s.university, { phd: 0, postdoc: 0, researcher: 0, cities: new Set() }]));
  for (const r of results) {
    if (!byUni.has(r.university)) byUni.set(r.university, { phd: 0, postdoc: 0, researcher: 0, cities: new Set() });
    const entry = byUni.get(r.university);
    if (r.type in entry) entry[r.type] += r.n;
    if (r.city) entry.cities.add(r.city);
  }
  const vacanciesByUni = new Map(SOURCES.map((s) => [s.university, s.vacanciesUrl]));
  const cards = [...byUni.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([uni, v]) => {
      const total = v.phd + v.postdoc + v.researcher;
      return `<article class="uni-card">
<h2><a href="${esc(uniPath(uni))}">${esc(uni)}</a></h2>
<p>${total ? `${total} open: ${v.phd} PhD · ${v.postdoc} postdoc · ${v.researcher} researcher<br>Cities: ${esc([...v.cities].join(", "))}` : "Nothing open today. We check every morning."}</p>
<p>${total ? `<a class="btn" href="${esc(uniPath(uni))}">See positions here</a>` : ""}
<a href="${esc(vacanciesByUni.get(uni) || "/universities")}" target="_blank" rel="noopener">Official vacancies ↗</a></p>
</article>`;
    })
    .join("\n");

  const body = `
<h1 class="page-title">Universities on this board</h1>
<p style="color:var(--muted);max-width:760px">Every day we read the official vacancy pages of these ${byUni.size} universities and keep only the PhD (doctoral), postdoc and researcher listings. Other Swedish universities use recruitment systems we can't read yet, and we add them once we have checked their feeds. Denmark, Norway and Finland are next, and you can <a href="/support">help fund that</a>.</p>
<div class="uni-grid">${cards || `<p>No open positions right now. The board refreshes every morning, so check back tomorrow.</p>`}</div>`;
  const uniItems = [...byUni.entries()]
    .filter(([, v]) => v.phd + v.postdoc + v.researcher > 0)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([uni], i) => ({ "@type": "ListItem", position: i + 1, url: `${CANONICAL_BASE}${uniPath(uni)}` }));
  return htmlPage(
    "Universities",
    "Swedish universities whose official PhD, postdoc and researcher vacancies are aggregated on this board.",
    body,
    "universities",
    200,
    "/universities",
    [{ "@context": "https://schema.org", "@type": "ItemList", name: `Swedish universities on ${SITE}`, itemListElement: uniItems }]
  );
}

async function typePage(env, type) {
  const t = TYPE_PAGES[type];
  const [{ rows: jobs }, { results: counts }] = await Promise.all([
    queryJobs(env, new URLSearchParams({ type })),
    env.DB.prepare(`SELECT university, COUNT(*) AS n FROM jobs WHERE deadline >= ? AND type = ? GROUP BY university`)
      .bind(todayStr(), type)
      .all(),
  ]);
  const perUni = counts.filter((r) => r.n > 0).sort((a, b) => a.university.localeCompare(b.university));
  const total = perUni.reduce((sum, r) => sum + r.n, 0);
  const today = todayStr();
  const status = total
    ? `${total === 1 ? `There is 1 open ${t.noun[0]}` : `There are ${total} open ${t.noun[1]}`} at ${perUni.length} ${perUni.length === 1 ? "university" : "universities"} on ${today}, sorted by closing date. Each listing links to the official advert, where you apply. We refresh the list every morning.`
    : `There are no open ${t.noun[1]} on the board today. We check every morning, so new ones show up here within a day of being published.`;
  const others = Object.entries(TYPE_PAGES)
    .filter(([key]) => key !== type)
    .map(([, o]) => `<a href="${o.path}">${o.nav}</a>`);
  const uniList = perUni
    .map((r) => `<li><a href="${esc(uniPath(r.university))}">${esc(r.university)}</a> (${r.n})</li>`)
    .join("");
  const body = `
<p class="crumbs"><a href="/">Open positions</a> / ${esc(t.nav)}</p>
<h1 class="page-title">${esc(t.title)}</h1>
<p style="color:var(--muted);max-width:760px">${esc(t.about)}</p>
<p style="color:var(--muted);max-width:760px">${esc(status)}</p>
<p>${others.join(" · ")} · <a href="/universities">Universities</a> · <a href="/about">How to apply</a></p>
${total ? `<section aria-label="${esc(t.title)}">
${jobs.map(jobCard).join("\n")}
</section>
<div class="job" style="margin-top:18px">
<h2>${esc(t.nav)} by university</h2>
<ul class="uni-links">${uniList}</ul>
</div>` : ""}`;
  return htmlPage(
    t.title,
    total
      ? `${total} open ${t.noun[1]} at Swedish universities, sorted by application deadline, with links to the official postings. Updated every morning.`
      : `${t.title}: open vacancies at Swedish universities, checked every morning against the official vacancy pages.`,
    body,
    "board",
    200,
    t.path,
    [
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: t.title,
        url: `${CANONICAL_BASE}${t.path}`,
        isPartOf: { "@id": `${CANONICAL_BASE}/#website` },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: total,
          itemListElement: jobs.slice(0, 50).map((j, i) => ({ "@type": "ListItem", position: i + 1, url: `${CANONICAL_BASE}/job/${j.slug}` })),
        },
      },
      breadcrumbLd([
        { name: "Open positions", url: `${CANONICAL_BASE}/` },
        { name: t.nav, url: `${CANONICAL_BASE}${t.path}` },
      ]),
    ],
    "website",
    { noindex: total === 0 }
  );
}

function systemSentence(s) {
  const uni = s.university;
  if (s.kind === "varbi" || s.kind === "varbi-api") return `${uni} advertises its vacancies in Varbi, and you apply there through the official posting.`;
  if (s.kind === "reachmee" || ["gu", "chalmers", "mau"].includes(s.key)) return `${uni} advertises its vacancies in ReachMee, and you apply there through the official posting.`;
  if (s.kind === "jobtech") return `We read ${uni}'s vacancies from Platsbanken, the job board of the Swedish Public Employment Service. Each listing links to the university's own advert, where you apply.`;
  return `${uni} advertises its vacancies on its own website, and you apply there through the official posting.`;
}

async function universityPage(env, slug) {
  const uni = UNI_BY_SLUG.get(slug);
  if (!uni) return notFoundPage();
  const [{ rows: jobs }, { results: counts }] = await Promise.all([
    queryJobs(env, new URLSearchParams({ uni: uni.name })),
    env.DB.prepare(`SELECT university, type, COUNT(*) AS n FROM jobs WHERE deadline >= ? GROUP BY university, type`)
      .bind(todayStr())
      .all(),
  ]);
  const byUni = new Map(UNIVERSITIES.map((u) => [u.name, { phd: 0, postdoc: 0, researcher: 0 }]));
  for (const r of counts) {
    const entry = byUni.get(r.university);
    if (entry && Object.hasOwn(entry, r.type)) entry[r.type] += r.n;
  }
  const mine = byUni.get(uni.name);
  const total = mine.phd + mine.postdoc + mine.researcher;
  // City cells can hold several places ("Stockholm och Södertälje").
  const cities = [
    ...new Set(jobs.flatMap((j) => (j.city || "").split(/\s*(?:,|\/|\boch\b|\band\b)\s*/)).map((c) => c.trim()).filter(Boolean)),
  ];
  const today = todayStr();
  const title = `PhD, postdoc and researcher positions at ${uni.name}`;
  const intro = total
    ? `${total === 1 ? "There is 1 open position" : `There are ${total} open positions`} at ${uni.name} on ${today}: ${mine.phd} PhD, ${mine.postdoc} postdoc and ${mine.researcher} researcher${cities.length ? `, in ${joinAnd(cities)}` : ""}. ${systemSentence(uni.source)} We refresh the list every morning and sort it by closing date.`
    : `${uni.name} has no open PhD, postdoc or researcher positions on this board today. We check every morning, so a new position shows up here within a day of being published. ${systemSentence(uni.source)}`;
  const others = UNIVERSITIES.filter((u) => u.slug !== uni.slug)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((u) => {
      const c = byUni.get(u.name);
      const n = c.phd + c.postdoc + c.researcher;
      return `<li><a href="/universities/${esc(u.slug)}">${esc(u.name)}</a> (${n ? `${n} open` : "nothing open"})</li>`;
    })
    .join("");
  const body = `
<p class="crumbs"><a href="/">Open positions</a> / <a href="/universities">Universities</a> / ${esc(uni.name)}</p>
<h1 class="page-title">${esc(title)}</h1>
<p style="color:var(--muted);max-width:760px">${esc(intro)}</p>
<p><a href="${esc(uni.source.vacanciesUrl)}" target="_blank" rel="noopener">Official vacancies at ${esc(uni.name)} ↗</a>${uni.website ? ` · <a href="${esc(uni.website)}" target="_blank" rel="noopener">University website ↗</a>` : ""} · <a href="/about">How to apply</a></p>
${total ? `<section aria-label="Open positions at ${esc(uni.name)}">
${jobs.map(jobCard).join("\n")}
</section>` : ""}
<div class="job" style="margin-top:18px">
<h2>Other universities on this board</h2>
<ul class="uni-links">${others}</ul>
</div>`;
  const path = `/universities/${uni.slug}`;
  return htmlPage(
    title,
    total
      ? `${total} open PhD, postdoc and researcher position${total === 1 ? "" : "s"} at ${uni.name}, sorted by application deadline, with links to the official postings. Updated every morning.`
      : `PhD, postdoc and researcher vacancies at ${uni.name}, checked every morning against the university's official vacancy page.`,
    body,
    "universities",
    200,
    path,
    [
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: title,
        url: `${CANONICAL_BASE}${path}`,
        isPartOf: { "@id": `${CANONICAL_BASE}/#website` },
        about: { "@type": "CollegeOrUniversity", name: uni.name, ...(uni.website ? { url: uni.website } : {}) },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: total,
          itemListElement: jobs.slice(0, 50).map((j, i) => ({ "@type": "ListItem", position: i + 1, url: `${CANONICAL_BASE}/job/${j.slug}` })),
        },
      },
      breadcrumbLd([
        { name: "Open positions", url: `${CANONICAL_BASE}/` },
        { name: "Universities", url: `${CANONICAL_BASE}/universities` },
        { name: uni.name, url: `${CANONICAL_BASE}${path}` },
      ]),
    ],
    "website",
    { noindex: total === 0 }
  );
}

function notFoundPage() {
  return htmlPage(
    "Not found",
    "That page does not exist on this board.",
    `<h1>Not found</h1><p>The page you asked for is not on this board.</p><p><a class="btn" href="/">Browse open positions</a></p>`,
    "",
    404
  );
}

function aboutPage() {
  const body = `
<h1 class="page-title">How to apply for a PhD, postdoc or researcher role in Sweden</h1>
<div class="job">
<h2>PhD positions are jobs</h2>
<p>A Swedish doctoral position is a salaried job, usually four years full-time, combining research, doctoral courses and often some teaching or departmental duties. You are admitted to a doctoral programme <em>and</em> employed by the department, and the advert covers both. Deadlines in the advert are hard deadlines.</p>
<h2>Postdocs are fixed-term research jobs</h2>
<p>A postdoc is a full-time, fixed-term research job, commonly two to three years. A doctoral degree is required; many adverts additionally require the PhD to have been awarded within roughly the last three years and to have been earned outside the hiring university. Always check the eligibility window in the specific advert.</p>
<h2>Researcher roles</h2>
<p>Universities also hire researchers (forskare), including assistant, associate and senior researchers, as well as research assistants (forskningsassistent), research fellows and staff scientists. These jobs are usually fixed-term and paid for by a research project. Research assistant roles typically do not require a doctorate and can be a good step towards a PhD; researcher roles usually require one. The advert states the requirements.</p>
<h2>Where the application goes</h2>
<p>You apply in the university's own recruitment system (most use Varbi) via the official posting linked from every listing here. Typical documents: CV, a short cover or personal letter explaining your fit, degree certificates and transcripts, and sometimes references or a publication list. Follow the list in the advert exactly, because it takes precedence over this summary.</p>
<h2>Before you apply</h2>
<p>Confirm the deadline in the official posting (postings can close early), check whether Swedish is required for the role, and note the contact person named in the advert if you have a question. This board never charges fees and never collects applications.</p>
</div>
<div class="job">
<h2>Sources refreshed daily</h2>
<ul>
${SOURCES.map((s) => `<li><a href="${esc(s.vacanciesUrl)}" target="_blank" rel="noopener">${esc(s.university)} vacancies ↗</a></li>`).join("")}
</ul>
</div>
<div class="job">
<h2>Frequently asked questions</h2>
${FAQS.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join("\n")}
</div>`;
  return htmlPage("How to apply", "How PhD (doctoral), postdoc and researcher hiring works at Swedish universities, where applications go, and answers to common questions.", body, "about", 200, "/about", [faqLd()]);
}

function alertsPage(params) {
  const ok = params.get("ok") === "1";
  const err = params.get("e") || "";
  const body = `
<h1 class="page-title">Save your alert preferences</h1>
<p style="color:var(--muted);max-width:700px">Tell us what you are looking for and we will store it in this board's database. Email alerts aren't switched on yet. When they start, the people on this list hear first.</p>
${ok ? `<div class="notice" role="status">Saved, thank you. Your preferences are stored. Email alerts aren't live yet, so we won't send anything until they are.</div>` : ""}
${err === "invalid" ? `<div class="notice" role="alert">That email address did not look valid. Please check it and try again.</div>` : ""}
${err === "rate" ? `<div class="notice" role="alert">This address has saved preferences several times today. Please wait a day before adding more.</div>` : ""}
<form class="alert-form" method="post" action="/alerts">
<label for="email">Email address</label>
<input id="email" name="email" type="email" required autocomplete="email" placeholder="you@example.org">
<label for="type_pref">Position type</label>
<select id="type_pref" name="type_pref">
<option value="all">All position types</option>
<option value="phd">PhD positions only</option>
<option value="postdoc">Postdocs only</option>
<option value="researcher">Researcher roles only</option>
</select>
<label for="field_pref">Field of interest (optional)</label>
<input id="field_pref" name="field_pref" type="text" placeholder="e.g. machine learning, marine ecology">
<label for="city_pref">Preferred city or university (optional)</label>
<input id="city_pref" name="city_pref" type="text" placeholder="e.g. Uppsala, Lund, Stockholm">
<div class="hp" aria-hidden="true"><label>Leave this field empty<input name="website" tabindex="-1" autocomplete="off"></label></div>
<button type="submit">Save my preferences</button>
</form>`;
  return htmlPage("Alerts", "Save your PhD, postdoc and researcher alert preferences for Swedish universities.", body, "alerts", 200, "/alerts", null, "website", { noindex: true });
}

async function handleAlertPost(request, env) {
  const contentType = request.headers.get("content-type") || "";
  if (!contentType.includes("application/x-www-form-urlencoded") && !contentType.includes("multipart/form-data")) {
    return new Response("Unsupported content type", { status: 415 });
  }
  const base = siteBase(request);
  const form = await request.formData();
  const honeypot = form.get("website");
  if (honeypot === null || String(honeypot)) {
    // Missing or filled honeypot: same success answer as a real signup, store
    // nothing. A real browser always submits the (empty) honeypot field.
    return Response.redirect(`${base}/alerts?ok=1`, 303);
  }
  const origin = request.headers.get("origin");
  if (origin) {
    const allowedHosts = new Set([
      new URL(request.url).host,
      "studysweden.pages.dev",
      "phd-postdoc-sweden.developer-hirai.workers.dev",
    ]);
    const fwdHost = request.headers.get("x-forwarded-host");
    if (fwdHost) allowedHosts.add(fwdHost);
    let originHost = null;
    try { originHost = new URL(origin).host; } catch { originHost = null; }
    if (!originHost || !allowedHosts.has(originHost)) {
      return Response.redirect(`${base}/alerts?e=invalid`, 303);
    }
  }
  const email = String(form.get("email") || "").trim().toLowerCase();
  if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return Response.redirect(`${base}/alerts?e=invalid`, 303);
  }
  const typePrefRaw = String(form.get("type_pref") || "all");
  const typePref = Object.hasOwn(TYPE_LABEL, typePrefRaw) ? typePrefRaw : "all";
  const fieldPref = String(form.get("field_pref") || "").trim().slice(0, 120);
  const cityPref = String(form.get("city_pref") || "").trim().slice(0, 120);

  const cutoff = new Date(Date.now() - 86400000).toISOString();
  const recent = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM alerts WHERE email = ? AND created_at > ?`
  ).bind(email, cutoff).first();
  if ((recent?.n ?? 0) >= 3) {
    return Response.redirect(`${base}/alerts?e=rate`, 303);
  }
  const globalRecent = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM alerts WHERE created_at > ?`
  ).bind(cutoff).first();
  if ((globalRecent?.n ?? 0) >= 100) {
    return Response.redirect(`${base}/alerts?e=rate`, 303);
  }
  await env.DB.prepare(
    `INSERT INTO alerts (email, type_pref, field_pref, city_pref, created_at) VALUES (?, ?, ?, ?, ?)`
  ).bind(email, typePref, fieldPref, cityPref, new Date().toISOString()).run();
  return Response.redirect(`${base}/alerts?ok=1`, 303);
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  donateUrl = donateHref(env.DONATE_URL);
  swishUrl = donateHref(env.SWISH_URL);

  // One URL per page: /about/ redirects to /about.
  if (path.length > 1 && path.endsWith("/")) {
    return new Response(null, { status: 301, headers: { location: `${path.replace(/\/+$/, "") || "/"}${url.search}`, ...SECURITY_HEADERS } });
  }

  if (path === "/og.png" && (request.method === "GET" || request.method === "HEAD")) {
    return new Response(ogImageBytes(), {
      headers: { "content-type": "image/png", "cache-control": "public, max-age=86400", ...SECURITY_HEADERS },
    });
  }

  if (path === "/health") {
    const row = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM jobs WHERE deadline >= ?`
    ).bind(todayStr()).first().catch(() => null);
    return jsonPage({ ok: true, open_positions: row?.n ?? null });
  }

  if (
    (path === "/robots.txt" || path === "/sitemap.xml" || path === "/llms.txt" || path === "/llms-full.txt" || path === `/${INDEXNOW_KEY_FILE}`) &&
    (request.method === "GET" || request.method === "HEAD")
  ) {
    if (path === `/${INDEXNOW_KEY_FILE}`) {
      return new Response(INDEXNOW_KEY, {
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600", ...SECURITY_HEADERS },
      });
    }
    if (path === "/llms.txt" || path === "/llms-full.txt") {
      const snap = await geoSnapshot(env);
      return new Response(path === "/llms.txt" ? buildLlmsTxt(snap) : buildLlmsFullTxt(snap), {
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600", ...SECURITY_HEADERS },
      });
    }
    if (path === "/robots.txt") {
      // Owner decision 2026-12-08: AI search and training crawlers allowed.
      // /api/ stays disallowed for all groups (llms.txt links /api/jobs for
      // citation/data; the llms routes themselves are not under /api/).
      const aiGroups = ["GPTBot", "OAI-SearchBot", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "CCBot"]
        .map((ua) => `User-agent: ${ua}\nAllow: /\nDisallow: /api/\n`)
        .join("\n");
      return new Response(
        `# ${SITE}: crawlers are welcome, including AI search and training crawlers (owner decision 2026-12-08).
# Machine-readable summary for AI/search agents: ${CANONICAL_BASE}/llms.txt (full text: ${CANONICAL_BASE}/llms-full.txt)
User-agent: *
Allow: /
Disallow: /api/

${aiGroups}
Sitemap: ${CANONICAL_BASE}/sitemap.xml
`,
        { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600", ...SECURITY_HEADERS } }
      );
    }
    const { results } = await env.DB.prepare(
      `SELECT slug, type, university, first_seen FROM jobs WHERE deadline >= ? ORDER BY deadline ASC`
    ).bind(todayStr()).all();
    return new Response(buildSitemapXml(results, todayStr()), {
      headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600", ...SECURITY_HEADERS },
    });
  }

  if (path === "/api/jobs") {
    const { rows: jobs, truncated } = await queryJobs(env, url.searchParams);
    return jsonPage({ count: jobs.length, truncated, jobs });
  }

  if (path === "/api/refresh" && request.method === "POST") {
    if (!env.REFRESH_TOKEN) return jsonPage({ ok: false, error: "refresh token not configured" }, 503);
    if (request.headers.get("x-refresh-token") !== env.REFRESH_TOKEN) {
      return jsonPage({ ok: false, error: "unauthorized" }, 401);
    }
    const result = await ingestAll(env);
    return jsonPage({ ok: true, ...result });
  }

  const isRead = request.method === "GET" || request.method === "HEAD";
  if (path === "/" && isRead) return boardPage(request, env);

  const jobMatch = path.match(/^\/job\/([a-z0-9-]+)$/);
  if (jobMatch && isRead) return jobPage(env, jobMatch[1]);

  if (path === "/universities" && isRead) return universitiesPage(env);
  if (TYPE_BY_PATH.has(path) && isRead) return typePage(env, TYPE_BY_PATH.get(path));
  const uniMatch = path.match(/^\/universities\/([a-z0-9-]+)$/);
  if (uniMatch && isRead) return universityPage(env, uniMatch[1]);
  if (path === "/about" && isRead) return aboutPage();
  if (path === "/support" && isRead) return supportPage();

  if (path === "/alerts" && isRead) return alertsPage(url.searchParams);
  if (path === "/alerts" && request.method === "POST") return handleAlertPost(request, env);

  if (path === "/api/refresh") return jsonPage({ ok: false, error: "POST only" }, 405);

  return notFoundPage();
}

export default {
  async fetch(request, env) {
    const res = await route(request, env);
    // The Pages front door sets x-forwarded-host. A request without it hit
    // the workers.dev origin directly, which must stay out of search.
    if (request.headers.get("x-forwarded-host")) return res;
    const out = new Response(res.body, res);
    out.headers.set("x-robots-tag", "noindex");
    return out;
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      ingestAll(env).catch((err) => {
        console.error(JSON.stringify({ event: "ingest_failed", message: String(err?.message || err) }));
      })
    );
  },
};
