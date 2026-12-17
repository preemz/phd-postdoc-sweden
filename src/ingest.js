// Ingestion for official Swedish university vacancy lists.
//
// Sources (all server-rendered list pages, no login, no API key):
//   - Varbi recruitment portals: Uppsala, Stockholm University, Umeå,
//     Karolinska Institutet, Lund, Karlstad, Mid Sweden, University West.
//     Same table markup for every Varbi tenant: title link
//     (what:job/jobID:N), city, department, deadline (YYYY-MM-DD).
//   - KTH: kth.se/lediga-jobb table. Title link /lediga-jobb/<id>, city,
//     department, "Sista ansökningsdag : YYYY-MM-DD".
//   - University of Gothenburg: gu.se/en/vacancies table linking to ReachMee
//     job pages (rmjob=N). Deadline and reference number are in the row text.
//   - Chalmers: ReachMee list (ext/I003/304) table rows linking to
//     .../job?...&job_id=N; deadline cell carries a hidden ISO date span.
//   - Linköping University: liu.se JSON listings API used by its own
//     vacancies page (rows: title, deadline, employment, ref, city,
//     department, category, job URL).
//   - Örebro University: oru.se/english/career/available-positions cards
//     linking to job/?jid=N; deadline inside the card text.
//   - Malmö University: mau.se/en/about-us/job-offers/current-vacancies
//     cards linking to ReachMee (ext/I005/1015, rmjob=N); deadline as
//     "Last day to apply: DD Month YYYY" inside the card text.
//
// Only PhD / doctoral and postdoc titles are kept. Everything else
// (professors, lecturers, admin, technicians) is dropped here, at ingest.

export const SOURCES = [
  {
    key: "varbi-uu",
    kind: "varbi",
    university: "Uppsala University",
    listUrl: "https://uu.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://uu.varbi.com/en/",
  },
  {
    key: "varbi-su",
    kind: "varbi",
    university: "Stockholm University",
    listUrl: "https://su.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://su.varbi.com/en/",
  },
  {
    key: "varbi-umu",
    kind: "varbi",
    university: "Umeå University",
    listUrl: "https://umu.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://umu.varbi.com/en/",
  },
  {
    key: "varbi-ki",
    kind: "varbi",
    university: "Karolinska Institutet",
    listUrl: "https://ki.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://ki.varbi.com/en/",
  },
  {
    key: "varbi-lu",
    kind: "varbi",
    university: "Lund University",
    listUrl: "https://lu.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://lu.varbi.com/en/",
  },
  {
    key: "varbi-kau",
    kind: "varbi",
    university: "Karlstad University",
    listUrl: "https://kau.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://kau.varbi.com/en/",
  },
  {
    key: "varbi-miun",
    kind: "varbi",
    university: "Mid Sweden University",
    listUrl: "https://miun.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://miun.varbi.com/en/",
  },
  {
    key: "varbi-hv",
    kind: "varbi",
    university: "University West",
    listUrl: "https://hv.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://hv.varbi.com/en/",
  },
  {
    key: "kth",
    kind: "kth",
    university: "KTH Royal Institute of Technology",
    listUrl: "https://www.kth.se/lediga-jobb",
    vacanciesUrl: "https://www.kth.se/lediga-jobb",
  },
  {
    key: "gu",
    kind: "gu",
    university: "University of Gothenburg",
    listUrl: "https://www.gu.se/en/vacancies",
    vacanciesUrl: "https://www.gu.se/en/vacancies",
  },
  {
    key: "chalmers",
    kind: "chalmers",
    university: "Chalmers University of Technology",
    listUrl:
      "https://web103.reachmee.com/ext/I003/304/main?site=5&lang=UK&validator=a72aeedd63ec10de71e46f8d91d0d57c",
    vacanciesUrl: "https://www.chalmers.se/en/about-chalmers/work-with-us/vacancies/",
  },
  {
    key: "liu",
    kind: "liu",
    university: "Linköping University",
    listUrl: "https://liu.se/api/job/listings",
    vacanciesUrl: "https://liu.se/en/work-at-liu/vacancies",
  },
  {
    key: "oru",
    kind: "oru",
    university: "Örebro University",
    listUrl: "https://www.oru.se/english/career/available-positions/",
    vacanciesUrl: "https://www.oru.se/english/career/available-positions/",
  },
  {
    key: "mau",
    kind: "mau",
    university: "Malmö University",
    listUrl: "https://mau.se/en/about-us/job-offers/current-vacancies/",
    vacanciesUrl: "https://mau.se/en/about-us/job-offers/current-vacancies/",
  },
];

const PHD_RE = /ph\.?\s?d|doctoral|doktorand/i;
const POSTDOC_RE = /postdoc|postdoktor|post-doctoral|postdoctoral/i;
// Titles that are senior/teaching roles even when the ad mentions a PhD.
const EXCLUDE_RE = /assistant professor|associate professor|professor|lecturer|lektor|adjunkt|amanuens/i;

export function classifyType(title) {
  if (POSTDOC_RE.test(title)) return "postdoc";
  if (PHD_RE.test(title) && !EXCLUDE_RE.test(title)) return "phd";
  return null;
}

// Ordered keyword rules (EN + SV). First match wins; department text is
// included because list rows often carry the field there, not in the title.
// Chemistry runs before Life sciences so "Microbial Chemistry" and
// biochemistry-in-a-chemistry-department land in Chemistry, not Medicine.
const FIELD_RULES = [
  ["Chemistry", /\bkemi\b|chemistry|chemical|kemisk|organometallic|electrolyte/i],
  ["Life sciences & medicine", /medic|klinisk|clinical|cancer|tum[oö]r|immun|neuro|genet|protein|biomed|biolog|biology|farmak|pharm|patient|h[aä]lsa|disease|sjukdom|brain|microb|biochem|biokemi|molekyl|cell|stamcell|stem cell|psykolog|psycholog|fysiolog|physiolog|adipocyte|oncolog|onkolog/i],
  ["Physics, materials & engineering", /fysik|physics|engineering|teknik|material|energy|energi|electrical|elektro|mekanik|mechanic|photon|fusion|plasma|battery|batteri|fluid|struktur|structural|space physics|astrophys|reglerteknik|automatic control|control theory/i],
  ["Mathematics & computer science", /mathemat|matematik|computer|datavetenskap|data science|machine learning|maskininl[aä]rning|artificial intelligence|artificiell intelligens|software|programvaru|comput|ber[aä]knings|statistik|statistic|algorithm|algoritm|information technology|informationsteknik|\bAI\b|robot/i],
  ["Earth, environment & climate", /earth|geolog|climate|klimat|environment|milj[oö]|marine|ocean|arctic|geografi|geograph|ecolog|ekologi|sustainab|h[aå]llbar|sea|hav|soil|mark\b/i],
  ["Economics & business", /ekonom|economics|business|f[oö]retag|management|finans|finance|marknadsf|marketing|entrepren|innovation|organisation|organiz/i],
  ["Social sciences", /sociolog|sociology|polit|psykolog|psycholog|education|pedagog|social|urban|regional|ethnolog|etnolog|information studies|informationsvetenskap|kriminolog|criminolog|demograph|migration|genus|gender|law|jurid|rätt|intervention|public health|folkh[aä]lsa/i],
  ["Humanities", /histor|history|filosofi|philosophy|spr[aå]k|language|linguist|litteratur|literature|teolog|theolog|archaeolog|arkeolog|music|musik|film|konst|art\b|religion|philosoph/i],
];

export function classifyField(text) {
  for (const [field, re] of FIELD_RULES) {
    if (re.test(text)) return field;
  }
  return "Interdisciplinary";
}

// Department strings on the list pages usually start with the university's own
// name ("Karolinska Institutet (KI), Department of …"); the board already shows
// the university separately, so strip that leading prefix (EN and SV names).
const UNI_ALIASES = {
  "varbi-uu": ["Uppsala University", "Uppsala universitet"],
  "varbi-su": ["Stockholm University", "Stockholms universitet"],
  "varbi-umu": ["Umeå University", "Umeå universitet"],
  "varbi-ki": ["Karolinska Institutet"],
  "varbi-lu": ["Lund University", "Lunds universitet"],
  kth: ["KTH Royal Institute of Technology", "Kungliga Tekniska högskolan", "KTH"],
  gu: ["University of Gothenburg", "Göteborgs universitet"],
  "varbi-kau": ["Karlstad University", "Karlstads universitet"],
  "varbi-miun": ["Mid Sweden University", "Mittuniversitetet"],
  "varbi-hv": ["University West", "Högskolan Väst"],
  chalmers: ["Chalmers University of Technology", "Chalmers tekniska högskola"],
  liu: ["Linköping University", "Linköpings universitet"],
  oru: ["Örebro University", "Örebro universitet"],
  mau: ["Malmö University", "Malmö universitet"],
};

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function cleanDept(department, sourceKey) {
  let d = String(department || "").trim();
  for (const alias of UNI_ALIASES[sourceKey] || []) {
    if (d.toLowerCase() === alias.toLowerCase()) return "";
    const prefix = new RegExp(`^${escapeRegExp(alias)}(?:\\s*\\([^)]*\\))?\\s*,\\s*`, "i");
    if (prefix.test(d)) {
      d = d.replace(prefix, "").trim();
      break;
    }
  }
  return d;
}

export function stripTags(s) {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function slugify(text) {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
}

function rowCells(rowHtml) {
  return [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => stripTags(m[1]));
}

function firstAnchor(rowHtml) {
  const m = rowHtml.match(/<a[^>]*>([\s\S]*?)<\/a>/);
  return m ? stripTags(m[1]) : "";
}

function isoDateIn(text) {
  const m = text.match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function absolutize(href, base) {
  try {
    return new URL(href, base).toString();
  } catch {
    return href;
  }
}

export function parseVarbi(htmlText, source) {
  const out = [];
  const seen = new Set();
  for (const rowMatch of htmlText.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const row = rowMatch[1];
    const link = row.match(/href="([^"]*what:job\/jobID:(\d+)\/?)"/);
    if (!link) continue;
    const sourceId = link[2];
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    const title = firstAnchor(row);
    const cells = rowCells(row);
    // Deadline comes from the last cell only; a row-wide first-date fallback
    // would silently turn a published-date column into the deadline.
    const deadline = isoDateIn(cells[cells.length - 1] || "");
    if (!title || !deadline) continue;
    const type = classifyType(title);
    if (!type) continue;
    const department = cleanDept(cells[2] || "", source.key);
    out.push({
      source: source.key,
      source_id: sourceId,
      title,
      type,
      university: source.university,
      department,
      city: cells[1] || "",
      field: classifyField(`${title} ${department}`),
      deadline,
      published_on: null,
      reference_no: null,
      apply_url: absolutize(link[1], source.listUrl),
      source_url: source.listUrl,
    });
  }
  return out;
}

export function parseKth(htmlText, source) {
  const out = [];
  const seen = new Set();
  for (const rowMatch of htmlText.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const row = rowMatch[1];
    const link = row.match(/href="(\/lediga-jobb\/(\d+)[^"]*)"/);
    if (!link) continue;
    const sourceId = link[2];
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    const title = firstAnchor(row);
    const cells = rowCells(row);
    const deadline = isoDateIn(cells[cells.length - 1] || "");
    if (!title || !deadline) continue;
    const type = classifyType(title);
    if (!type) continue;
    const department = cleanDept(cells[2] || "", source.key);
    out.push({
      source: source.key,
      source_id: sourceId,
      title,
      type,
      university: source.university,
      department,
      city: cells[1] || "Stockholm",
      field: classifyField(`${title} ${department}`),
      deadline,
      published_on: null,
      reference_no: null,
      apply_url: absolutize(link[1], source.listUrl),
      source_url: source.listUrl,
    });
  }
  return out;
}

export function parseGu(htmlText, source) {
  const out = [];
  const seen = new Set();
  for (const rowMatch of htmlText.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const row = rowMatch[1];
    const link = row.match(/href="(https:\/\/web103\.reachmee\.com\/[^"]*rmjob=(\d+)[^"]*)"/);
    if (!link) continue;
    const sourceId = link[2];
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    const title = firstAnchor(row);
    const rowText = stripTags(row);
    const deadlineMatch = rowText.match(/Application deadline\s*:?\s*(\d{4}-\d{2}-\d{2})/i);
    const deadline = deadlineMatch ? deadlineMatch[1] : null;
    if (!title || !deadline) continue;
    const type = classifyType(title);
    if (!type) continue;
    const refMatch = rowText.match(/Reference no\s*:?\s*([A-Z]{2,4}\s?\d{4}\/\d+)/i);
    out.push({
      source: source.key,
      source_id: sourceId,
      title,
      type,
      university: source.university,
      department: "",
      city: "Gothenburg",
      field: classifyField(title),
      deadline,
      published_on: null,
      reference_no: refMatch ? refMatch[1].toUpperCase() : null,
      apply_url: link[1].replace(/&amp;/g, "&"),
      source_url: source.listUrl,
    });
  }
  return out;
}

// Chalmers ReachMee list: table rows with single-quoted hrefs to
// .../job?...&job_id=N. Cells: ref no, title, deadline (hidden ISO span +
// DD/MM/YYYY), organisation, position category.
export function parseChalmers(htmlText, source) {
  const out = [];
  const seen = new Set();
  for (const rowMatch of htmlText.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const row = rowMatch[1];
    const link = row.match(/href=['"]([^'"]*web103\.reachmee\.com\/ext\/I003\/304\/job\?[^'"]*job_id=(\d+))['"]/);
    if (!link) continue;
    const sourceId = link[2];
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    const title = firstAnchor(row);
    const cells = rowCells(row);
    const deadline = isoDateIn(cells[2] || "");
    if (!title || !deadline) continue;
    const type = classifyType(title);
    if (!type) continue;
    const department = cells[3] || "";
    out.push({
      source: source.key,
      source_id: sourceId,
      title,
      type,
      university: source.university,
      department,
      city: "Gothenburg",
      field: classifyField(`${title} ${department}`),
      deadline,
      published_on: null,
      reference_no: /^\d{6,}$/.test(cells[0] || "") ? cells[0] : null,
      apply_url: link[1].replace(/&amp;/g, "&"),
      source_url: source.listUrl,
    });
  }
  return out;
}

// Linköping University listings API: JSON {data: [[title, deadline,
// employment, ref, city, department, ?, category, jobUrl], ...]}.
export function parseLiu(jsonText, source) {
  let data;
  try {
    data = JSON.parse(jsonText)?.data;
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out = [];
  const seen = new Set();
  for (const row of data) {
    if (!Array.isArray(row) || row.length < 9) continue;
    const [title, deadline, , referenceNo, city, department, , , jobUrl] = row;
    const idMatch = String(jobUrl || "").match(/\/lediga-jobb\/(\d+)/);
    if (!title || !idMatch || !/^\d{4}-\d{2}-\d{2}$/.test(String(deadline || ""))) continue;
    const sourceId = idMatch[1];
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    const type = classifyType(String(title));
    if (!type) continue;
    const dept = cleanDept(String(department || ""), source.key);
    out.push({
      source: source.key,
      source_id: sourceId,
      title: String(title).trim(),
      type,
      university: source.university,
      department: dept,
      city: String(city || "").trim(),
      field: classifyField(`${title} ${dept}`),
      deadline: String(deadline),
      published_on: null,
      reference_no: referenceNo ? String(referenceNo) : null,
      apply_url: String(jobUrl),
      source_url: source.listUrl,
    });
  }
  return out;
}

// Örebro University: vacancy cards; the whole card is one anchor wrapping
// title + employment form + "The application deadline is YYYY-MM-DD".
export function parseOru(htmlText, source) {
  const out = [];
  const seen = new Set();
  for (const m of htmlText.matchAll(/href="(\/english\/career\/available-positions\/job\/\?jid=(\d+))"[^>]*>([\s\S]*?)<\/a>/g)) {
    const sourceId = m[2];
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    const text = stripTags(m[3]);
    const dm = text.match(/application deadline is\s*(\d{4}-\d{2}-\d{2})/i) || text.match(/(\d{4}-\d{2}-\d{2})/);
    const deadline = dm ? dm[1] : null;
    const title = text.split(/\s+(?:Fixed-term|Permanent|Temporary|Time-limited)\b/)[0].trim();
    if (!title || !deadline) continue;
    const type = classifyType(title);
    if (!type) continue;
    out.push({
      source: source.key,
      source_id: sourceId,
      title,
      type,
      university: source.university,
      department: "",
      city: "Örebro",
      field: classifyField(title),
      deadline,
      published_on: null,
      reference_no: null,
      apply_url: absolutize(m[1], source.listUrl),
      source_url: source.listUrl,
    });
  }
  return out;
}

const MONTHS = {
  january: 1, jan: 1, januari: 1,
  february: 2, feb: 2, februari: 2,
  march: 3, mar: 3, mars: 3,
  april: 4, apr: 4,
  may: 5, maj: 5,
  june: 6, jun: 6, juni: 6,
  july: 7, jul: 7, juli: 7,
  august: 8, aug: 8, augusti: 8,
  september: 9, sep: 9,
  october: 10, oct: 10, oktober: 10,
  november: 11, nov: 11,
  december: 12, dec: 12,
};

// "11 January 2027" / "11 januari 2027" -> "2027-01-11"
function longDateIn(text) {
  const m = String(text || "").match(/(\d{1,2})\s+([A-Za-zåäöÅÄÖ]+)\s+(\d{4})/);
  if (!m) return null;
  const month = MONTHS[m[2].toLowerCase()];
  if (!month) return null;
  return `${m[3]}-${String(month).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

// Malmö University: vacancy cards linking to ReachMee (rmjob=N). Card text:
// "Title Malmö universitet / <unit> Last day to apply: DD Month YYYY ...".
export function parseMau(htmlText, source) {
  const out = [];
  const seen = new Set();
  for (const m of htmlText.matchAll(/href="(https:\/\/web103\.reachmee\.com\/ext\/I005\/1015\/main\?[^"]*rmjob=(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const sourceId = m[2];
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    const text = stripTags(m[3]);
    const deadline = longDateIn(text.match(/Last day to apply:?\s*([^\s]+\s+[^\s]+\s+\d{4})/i)?.[1] || "") || longDateIn(text);
    const title = text.split(/\s+Malmö universitet\s*\//)[0].trim();
    if (!title || !deadline) continue;
    const type = classifyType(title);
    if (!type) continue;
    const deptMatch = text.match(/Malmö universitet\s*\/\s*(.*?)\s*Last day to apply/i);
    const department = deptMatch ? deptMatch[1].trim() : "";
    out.push({
      source: source.key,
      source_id: sourceId,
      title,
      type,
      university: source.university,
      department,
      city: "Malmö",
      field: classifyField(`${title} ${department}`),
      deadline,
      published_on: null,
      reference_no: null,
      apply_url: m[1].replace(/&amp;/g, "&"),
      source_url: source.listUrl,
    });
  }
  return out;
}

export function parseSource(htmlText, source) {
  if (source.kind === "kth") return parseKth(htmlText, source);
  if (source.kind === "gu") return parseGu(htmlText, source);
  if (source.kind === "chalmers") return parseChalmers(htmlText, source);
  if (source.kind === "liu") return parseLiu(htmlText, source);
  if (source.kind === "oru") return parseOru(htmlText, source);
  if (source.kind === "mau") return parseMau(htmlText, source);
  return parseVarbi(htmlText, source);
}

function sqlText(value) {
  return `'${String(value ?? "").replace(/'/g, "''")}'`;
}

// One multi-row INSERT per source = one D1 query per source, which keeps the
// daily cron well inside the free-plan per-invocation query cap.
export function buildUpsertSql(rows, today, sourceKey) {
  const sourceRows = rows.filter((r) => r.source === sourceKey);
  if (!sourceRows.length) return null;
  const values = sourceRows.map((r) => {
    const slug = `${r.source}-${r.source_id}`;
    return [
      sqlText(slug),
      sqlText(r.source),
      sqlText(r.source_id),
      sqlText(r.title),
      sqlText(r.type),
      sqlText(r.university),
      sqlText(r.department),
      sqlText(r.city),
      sqlText(r.field),
      sqlText(r.deadline),
      sqlText(r.published_on),
      sqlText(r.reference_no),
      sqlText(r.apply_url),
      sqlText(r.source_url),
      sqlText(today),
      sqlText(today),
    ].join(", ");
  });
  return (
    `INSERT INTO jobs (slug, source, source_id, title, type, university, department, city, field, deadline, published_on, reference_no, apply_url, source_url, first_seen, last_seen) VALUES ` +
    values.map((v) => `(${v})`).join(", ") +
    ` ON CONFLICT(source, source_id) DO UPDATE SET title=excluded.title, type=excluded.type, university=excluded.university, department=excluded.department, city=excluded.city, field=excluded.field, deadline=excluded.deadline, reference_no=excluded.reference_no, apply_url=excluded.apply_url, source_url=excluded.source_url, last_seen=excluded.last_seen`
  );
}

// "Today" for Swedish deadlines is the Europe/Stockholm calendar date, not
// UTC — between 23:00 and 00:00 UTC the UTC date is already wrong here.
export function todayStr(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Stockholm",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

const FETCH_TIMEOUT_MS = 20000;

async function fetchWithTimeout(fetchFn, url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetchFn(url, {
      headers: { "user-agent": "PhDPostdocSwedenBoard/0.1 (public vacancy aggregator)" },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

// Per-source isolation: one failing (or silently empty) source must not abort
// the whole refresh, and must not prune that source's existing rows either.
// A source is "ok" only when it fetched successfully AND parsed to >0 open
// rows; a zero-row parse almost always means the list markup changed.
export async function fetchAllListings(fetchFn = fetch, today = todayStr()) {
  const all = [];
  const perSource = {};
  const errors = [];
  const okSources = [];
  for (const source of SOURCES) {
    try {
      const res = await fetchWithTimeout(fetchFn, source.listUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const htmlText = await res.text();
      const rows = parseSource(htmlText, source).filter((r) => r.deadline >= today);
      if (!rows.length) throw new Error("zero open PhD/postdoc rows parsed (markup changed?)");
      perSource[source.key] = rows.length;
      okSources.push(source.key);
      all.push(...rows);
    } catch (err) {
      perSource[source.key] = 0;
      errors.push({ source: source.key, message: String(err?.message || err) });
    }
  }
  return { rows: all, perSource, errors, okSources };
}

// Worker entry point: called by the daily cron and by POST /api/refresh.
// Prunes, per successfully-fetched source, rows no longer listed there
// (withdrawn postings) instead of leaving them live until their deadline.
export async function ingestAll(env, fetchFn = fetch) {
  const today = todayStr();
  const { rows, perSource, errors, okSources } = await fetchAllListings(fetchFn, today);
  let upserted = 0;
  for (const source of SOURCES) {
    if (!okSources.includes(source.key)) continue;
    const sql = buildUpsertSql(rows, today, source.key);
    if (!sql) continue;
    await env.DB.prepare(sql).run();
    upserted += perSource[source.key] || 0;
    await env.DB.prepare(`DELETE FROM jobs WHERE source = ? AND last_seen < ?`).bind(source.key, today).run();
  }
  await env.DB.prepare(`DELETE FROM jobs WHERE deadline < ?`).bind(today).run();
  return { today, upserted, perSource, errors };
}
