import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SOURCES,
  classifyType,
  classifyField,
  cleanDept,
  todayStr,
  parseVarbi,
  parseKth,
  parseGu,
  parseChalmers,
  parseLiu,
  parseOru,
  parseMau,
  parseReachmee,
  parseVarbiApi,
  parseJobtech,
  parseDu,
  parseSource,
  stripTags,
  buildUpsertSql,
  buildPruneStatement,
  fetchAllListings,
  slugify,
} from "../src/ingest.js";
import { daysLeft, daysLeftText, safeHref, donateHref, jobPostingLd, buildSitemapXml, faqLd } from "../src/index.js";

const byKey = (key) => SOURCES.find((s) => s.key === key);

test("classifyType: postdoc wins, phd and researcher detected in EN and SV, other roles dropped", () => {
  assert.equal(classifyType("Postdoctoral position in Mathematics"), "postdoc");
  assert.equal(classifyType("Postdoktor inom området hälsa"), "postdoc");
  assert.equal(classifyType("PhD student in plant demography"), "phd");
  assert.equal(classifyType("Doktorand i datavetenskap"), "phd");
  assert.equal(classifyType("Doctoral student in Marine Science"), "phd");
  assert.equal(classifyType("Professor of Film Studies"), null);
  assert.equal(classifyType("Senior Lecturer in Hindi"), null);
  assert.equal(classifyType("Doktorand i robotik och artificiell intelligens"), "phd");
  assert.equal(classifyType("Postdoctoral researcher in electronic systems design"), "postdoc");
});

test("classifyType: researcher roles kept, research support staff dropped", () => {
  assert.equal(classifyType("Research assistant in protein biochemistry"), "researcher");
  assert.equal(classifyType("Researcher in health economics"), "researcher");
  assert.equal(classifyType("Forskare inom Biofarmaci"), "researcher");
  assert.equal(classifyType("Biträdande forskare"), "researcher");
  assert.equal(classifyType("Forskningsassistent i psykologi"), "researcher");
  assert.equal(classifyType("Associate Researcher in Translational Oncogenomics"), "researcher");
  assert.equal(classifyType("Staff scientist i folkhälsovetenskap"), "researcher");
  assert.equal(classifyType("Research engineer in bioinformatics"), null);
  assert.equal(classifyType("Förste forskningsingenjör till robotik och AI"), null);
  assert.equal(classifyType("Research coordinator"), null);
  assert.equal(classifyType("Forskningshandläggare"), null);
  assert.equal(classifyType("Research assistant professor in AI"), null);
  assert.equal(classifyType("Biträdande universitetslektor i maskininlärning"), null);
});

test("stripTags decodes named and numeric entities once", () => {
  assert.equal(stripTags("<td>J&ouml;nk&ouml;ping</td>"), "Jönköping");
  assert.equal(stripTags("Ume&aring; &amp; Lule&#229;"), "Umeå & Luleå");
  assert.equal(stripTags("Alzheimer&#x2019;s &amp;lt;b&amp;gt;"), "Alzheimer’s &lt;b&gt;");
  assert.equal(stripTags("&bogus; stays"), "&bogus; stays");
});

test("classifyField picks a field from title and department keywords", () => {
  assert.match(classifyField("PhD in Computational Oncology, Department of Oncology-Pathology"), /Life sciences/);
  assert.equal(classifyField("Doctoral student in Computer Science"), "Computer science");
  assert.match(classifyField("PhD student in Chemistry, Department of Chemistry - BMC"), /Chemistry/);
  assert.match(classifyField("Postdoc in urban and regional studies"), /Social sciences/);
  assert.equal(classifyField("PhD in Underwater Basket Weaving of Unusual Materials"), "Physics, materials & engineering");
});

test("classifyField: chemistry beats life sciences when both keywords present", () => {
  assert.equal(
    classifyField("PhD student in Microbial Chemistry with a focus on nitrogen-fixing cyanobacteria, Department of Chemistry"),
    "Chemistry"
  );
  assert.equal(classifyField("PhD position in Biochemistry, Faculty of Chemistry, Department of Chemistry - BMC"), "Chemistry");
});

test("classifyField splits computing into AI, computer science, data science, software engineering and maths", () => {
  assert.equal(classifyField("Doktorand inom maskininlärning"), "AI & machine learning");
  assert.equal(classifyField("Doctoral student in large language model interpretability"), "AI & machine learning");
  assert.equal(classifyField("Postdoktor i robotik och artificiell intelligens"), "AI & machine learning");
  assert.equal(classifyField("Doktorand inom AI-driven upptäckt för distribuerade system"), "AI & machine learning");
  assert.equal(classifyField("Postdoc in AI for software engineering"), "Software engineering");
  assert.equal(classifyField("Doktorand inom mjukvaruteknik"), "Software engineering");
  assert.equal(classifyField("Three Doctoral students in Mathematical Statistics"), "Data science & statistics");
  assert.equal(classifyField("Postdoctoral Researcher in Biostatistics"), "Data science & statistics");
  assert.equal(classifyField("Doctoral student in the Foundations of Cryptography"), "Computer science");
  assert.equal(classifyField("Doktorand inom datavetenskap"), "Computer science");
  assert.equal(classifyField("Doctoral student in algebra"), "Mathematics");
  assert.equal(classifyField("Doktorander inom matematik"), "Mathematics");
});

test("classifyField reads the title first and the department only as a fallback", () => {
  // KTH's EECS school name contains "datavetenskap"; the title says power systems.
  assert.equal(
    classifyField("Postdoktor inom skydd av vindkraftparker", "Skolan för elektroteknik och datavetenskap"),
    "Physics, materials & engineering"
  );
  assert.equal(classifyField("Doktorand i skogspatologi", "Faculty of Forest Sciences"), "Earth, environment & climate");
  assert.equal(classifyField("Research Assistant", "Department of Zoology"), "Life sciences & medicine");
  assert.equal(classifyField("Researcher"), "Interdisciplinary");
});

test("classifyField avoids word-fragment matches", () => {
  // "sea" inside "researcher", "ecology" inside "gynaecology", "informatik" inside "bioinformatik".
  assert.equal(classifyField("Researcher in planet formation using N-body methods"), "Physics, materials & engineering");
  assert.equal(classifyField("Research specialist to the division of obstetrics and gynaecology"), "Life sciences & medicine");
  assert.equal(classifyField("Postdoktor inom bioinformatik"), "Life sciences & medicine");
  assert.equal(classifyField("Doktorandtjänst inom biogeokemi och sjöfågelekologi"), "Earth, environment & climate");
  assert.equal(
    classifyField("Doctoral student in Peace and Development Research with a focus on human rights in responses to transnational organized crime"),
    "Social sciences"
  );
  assert.equal(classifyField("Doctoral student in Language Technology"), "Computer science");
});

test("classifyType treats the 'Posdoctoral' misspelling as a postdoc", () => {
  assert.equal(classifyType("Up to four Posdoctoral positions in Mathematics"), "postdoc");
});

test("todayStr uses the Europe/Stockholm calendar date, not UTC", () => {
  // 23:30 UTC on 6 Dec is already 00:30 on 7 Dec in Stockholm (CET).
  assert.equal(todayStr(new Date("2026-12-06T23:30:00Z")), "2026-12-07");
  assert.equal(todayStr(new Date("2026-12-06T10:00:00Z")), "2026-12-06");
  // Summer: CEST is UTC+2, so 22:30 UTC is already the next day locally.
  assert.equal(todayStr(new Date("2027-06-01T22:30:00Z")), "2027-06-02");
});

test("daysLeft is a whole-day calendar diff and daysLeftText pluralises correctly", () => {
  const now = new Date("2026-12-06T10:00:00Z"); // Stockholm: 2026-12-06
  assert.equal(daysLeft("2026-12-06", now), 0);
  assert.equal(daysLeft("2026-12-07", now), 1);
  assert.equal(daysLeft("2026-12-13", now), 7);
  assert.equal(daysLeft("2026-12-05", now), -1);
  assert.equal(daysLeftText(0), "Closes today");
  assert.equal(daysLeftText(1), "1 day left");
  assert.equal(daysLeftText(2), "2 days left");
  assert.equal(daysLeftText(-3), "Closed");
});

test("safeHref only allows http(s) URLs", () => {
  assert.equal(safeHref("https://uu.varbi.com/en/what:job/jobID:1/"), "https://uu.varbi.com/en/what:job/jobID:1/");
  assert.equal(safeHref("javascript:alert(1)"), "#");
  assert.equal(safeHref("data:text/html;base64,x"), "#");
  assert.equal(safeHref("not a url"), "#");
});

test("jobPostingLd builds a valid JobPosting without invented salary", () => {
  const ld = jobPostingLd(
    {
      title: "PhD student in Plant Demography",
      type: "phd",
      university: "Uppsala University",
      department: "Department of Ecology and Genetics",
      city: "Uppsala",
      deadline: "2027-01-18",
      published_on: null,
      first_seen: "2026-12-06",
      reference_no: "UFV-PA 2026/1234",
      apply_url: "https://uu.varbi.com/en/what:job/jobID:985215/",
    },
    "https://www.uu.se/"
  );
  assert.equal(ld["@type"], "JobPosting");
  assert.equal(ld.validThrough, "2027-01-18T23:59:59+01:00");
  assert.equal(ld.datePosted, "2026-12-06");
  assert.equal(ld.employmentType, "TEMPORARY");
  assert.equal(ld.directApply, false);
  assert.equal(ld.hiringOrganization.name, "Uppsala University");
  assert.equal(ld.hiringOrganization.sameAs, "https://www.uu.se/");
  assert.equal(ld.jobLocation.address.addressCountry, "SE");
  assert.equal(ld.identifier.value, "UFV-PA 2026/1234");
  assert.ok(!("baseSalary" in ld));
});

test("buildSitemapXml lists static pages and job URLs on the canonical host", () => {
  const xml = buildSitemapXml([{ slug: "varbi-uu-985215", last_seen: "2026-12-06", first_seen: "2026-12-01" }], "2026-12-06");
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes("<loc>https://studysweden.pages.dev/</loc>"));
  // first_seen, not last_seen: last_seen moves every morning.
  assert.ok(xml.includes("<loc>https://studysweden.pages.dev/job/varbi-uu-985215</loc><lastmod>2026-12-01</lastmod>"));
  assert.ok(xml.includes("<url><loc>https://studysweden.pages.dev/about</loc></url>"));
  assert.ok(!xml.includes("/alerts"));
});

test("faqLd mirrors the visible FAQ questions", () => {
  const ld = faqLd();
  assert.equal(ld["@type"], "FAQPage");
  assert.equal(ld.mainEntity.length, 6);
  assert.match(ld.mainEntity[0].name, /How do I apply for a PhD/);
  assert.match(ld.mainEntity[1].acceptedAnswer.text, /salaried job/);
});

test("slugify normalises Swedish letters", () => {
  assert.equal(slugify("Umeå Universitet — Ångström Lab!"), "umea-universitet-angstrom-lab");
});

test("cleanDept strips the university-name prefix in EN and SV forms", () => {
  assert.equal(cleanDept("Karolinska Institutet (KI), Department of Neuroscience", "varbi-ki"), "Department of Neuroscience");
  assert.equal(cleanDept("Uppsala University, Department of Chemistry - BMC", "varbi-uu"), "Department of Chemistry - BMC");
  assert.equal(cleanDept("Uppsala universitet, Institutionen för farmaci", "varbi-uu"), "Institutionen för farmaci");
  assert.equal(cleanDept("KTH Royal Institute of Technology, Skolan för teknikvetenskap", "kth"), "Skolan för teknikvetenskap");
  assert.equal(cleanDept("Lunds universitet", "varbi-lu"), "");
  assert.equal(cleanDept("Department of Physics", "varbi-uu"), "Department of Physics");
});

const varbiHtml = `
<table>
<tr><td><a href="https://uu.varbi.com/en/what:job/jobID:988424/">PhD in Political Science (at least three positions)</a></td><td>Uppsala</td><td>Uppsala University,Department of Government</td><td>2027-01-25</td></tr>
<tr><td><a href="https://uu.varbi.com/en/what:job/jobID:990674/">Postdoctoral position in Experimental Hadron Physics</a></td><td>Uppsala</td><td>Uppsala University, Department of Physics and Astronomy</td><td>2027-01-15</td></tr>
<tr><td><a href="https://uu.varbi.com/en/what:job/jobID:111/">Associate Professor in Mathematical Statistics</a></td><td>Uppsala</td><td>Dept of Mathematics</td><td>2027-01-19</td></tr>
</table>`;

test("parseVarbi keeps PhD/postdoc rows, drops professor rows, extracts fields", () => {
  const rows = parseVarbi(varbiHtml, byKey("varbi-uu"));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].source_id, "988424");
  assert.equal(rows[0].type, "phd");
  assert.equal(rows[0].city, "Uppsala");
  assert.equal(rows[0].deadline, "2027-01-25");
  assert.equal(rows[0].university, "Uppsala University");
  assert.equal(rows[1].type, "postdoc");
});

const kthHtml = `
<table>
<tr><td><a href="/lediga-jobb/988874?l=sv">Postdoktor inom generativ AI för humanoida assistansrobotar</a></td><td>Stockholm</td><td>KTH Royal Institute of Technology, Skolan för elektroteknik och datavetenskap</td><td>Sista ansökningsdag : 2026-12-09</td></tr>
<tr><td><a href="/lediga-jobb/123?l=sv">Administratör till biblioteket</a></td><td>Stockholm</td><td>KTH</td><td>Sista ansökningsdag : 2026-12-20</td></tr>
</table>`;

test("parseKth absolutises links and keeps only postdoc row", () => {
  const rows = parseKth(kthHtml, byKey("kth"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].type, "postdoc");
  assert.equal(rows[0].apply_url, "https://www.kth.se/lediga-jobb/988874?l=sv");
  assert.equal(rows[0].city, "Stockholm");
});

const guHtml = `
<table>
<tr><td><a href="https://web103.reachmee.com/ext/I005/1035/main?site=7&amp;validator=abc&amp;lang=UK&amp;rmpage=job&amp;rmjob=42152">Doctoral student in Marine Science</a></td><td>Type of employment Fixed term</td><td>Reference no PAR 2026/955</td><td>Application deadline 2027-01-07</td></tr>
</table>`;

test("parseGu extracts deadline, reference number and unescaped ReachMee URL", () => {
  const rows = parseGu(guHtml, byKey("gu"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].type, "phd");
  assert.equal(rows[0].deadline, "2027-01-07");
  assert.equal(rows[0].reference_no, "PAR 2026/955");
  assert.equal(rows[0].city, "Gothenburg");
  assert.ok(rows[0].apply_url.includes("&validator=abc&"));
  assert.ok(!rows[0].apply_url.includes("&amp;"));
});

const chalmersHtml = `
<table>
<tr><td>20260588</td><td><a href='https://web103.reachmee.com/ext/I003/304/job?site=5&amp;lang=UK&amp;validator=abc&amp;job_id=15235' class='btn btn-link'>Doctoral student in computational materials design</a></td><td><span class='show-mobile'>Application deadline:</span><span data-order="1" style="display:none">2027-01-15</span> 15/01/2027</td><td>Chemistry and chemical engineering</td><td>PhD Student Positions</td></tr>
<tr><td>20260595</td><td><a href='https://web103.reachmee.com/ext/I003/304/job?site=5&amp;lang=UK&amp;validator=abc&amp;job_id=15242' class='btn btn-link'>Research assistent in sustainable and healthy diets</a></td><td><span data-order="1" style="display:none">2026-12-18</span> 18/12/2026</td><td>Life sciences</td><td>Technical and Administrative staff</td></tr>
</table>`;

test("parseChalmers keeps doctoral row, reads hidden ISO deadline, unescapes URL", () => {
  const rows = parseChalmers(chalmersHtml, byKey("chalmers"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].source_id, "15235");
  assert.equal(rows[0].type, "phd");
  assert.equal(rows[0].deadline, "2027-01-15");
  assert.equal(rows[0].department, "Chemistry and chemical engineering");
  assert.equal(rows[0].reference_no, "20260588");
  assert.ok(rows[0].apply_url.includes("&validator=abc&"));
  assert.ok(!rows[0].apply_url.includes("&amp;"));
});

test("parseLiu reads the JSON listings API and drops non-PhD rows", () => {
  const json = JSON.stringify({
    data: [
      ["Doktorand i datalogi med inriktning i cybersäkerhet", "2027-01-06", "Tidsbegränsad anställning", "LiU-2026-00001", "Linköping", "IDA - Institutionen för datavetenskap", "", "Doktorand", "https://liu.se/jobba-pa-liu/lediga-jobb/30195"],
      ["Universitetslektor i sociologi", "2027-01-18", "Tillsvidareanställning", "LiU-2026-03805", "Linköping", "IBL", "", "Lärare och Forskare", "https://liu.se/jobba-pa-liu/lediga-jobb/29821"],
      ["Postdoktor inom teoretisk fysik", "2026-12-14", "Tidsbegränsad anställning", "LiU-2026-00002", "Linköping", "IFM", "", "Lärare och Forskare", "https://liu.se/jobba-pa-liu/lediga-jobb/30243"],
    ],
  });
  const rows = parseLiu(json, byKey("liu"));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].source_id, "30195");
  assert.equal(rows[0].type, "phd");
  assert.equal(rows[0].deadline, "2027-01-06");
  assert.equal(rows[0].reference_no, "LiU-2026-00001");
  assert.equal(rows[1].type, "postdoc");
  assert.deepEqual(parseLiu("not json", byKey("liu")), []);
});

test("parseOru extracts title and deadline from vacancy cards", () => {
  const html = `
<a href="/english/career/available-positions/job/?jid=20260303"><h3>Doctoral student in Mechanical Engineering</h3><p>Fixed-term position Full time The application deadline is 2026-12-18</p></a>
<a href="/english/career/available-positions/job/?jid=20260307"><h3>Professors of Statistics</h3><p>Permanent position Full time The application deadline is 2027-01-20</p></a>`;
  const rows = parseOru(html, byKey("oru"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].source_id, "20260303");
  assert.equal(rows[0].title, "Doctoral student in Mechanical Engineering");
  assert.equal(rows[0].deadline, "2026-12-18");
  assert.equal(rows[0].apply_url, "https://www.oru.se/english/career/available-positions/job/?jid=20260303");
});

test("parseMau extracts long-form deadline and unit from ReachMee cards", () => {
  const html = `
<a href="https://web103.reachmee.com/ext/I005/1015/main?site=7&amp;validator=abc&amp;lang=UK&amp;rmpage=job&amp;rmjob=5006">Employment as a doctoral student in History and History Didactics Malmö universitet / 3000 LS gemensamt Last day to apply: 11 January 2027 Published: 25 November 2026</a>
<a href="https://web103.reachmee.com/ext/I005/1015/main?site=7&amp;validator=abc&amp;lang=UK&amp;rmpage=job&amp;rmjob=4974">Employment as a doctoral student in education Malmö universitet / 3000 LS gemensamt Last day to apply: 15 January 2027</a>`;
  const rows = parseMau(html, byKey("mau"));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].source_id, "5006");
  assert.equal(rows[0].type, "phd");
  assert.equal(rows[0].title, "Employment as a doctoral student in History and History Didactics");
  assert.equal(rows[0].deadline, "2027-01-11");
  assert.ok(!rows[0].apply_url.includes("&amp;"));
});

test("new Varbi universities are registered sources", () => {
  for (const key of ["varbi-kau", "varbi-miun", "varbi-hv", "varbi-hh", "varbi-hkr", "varbi-fhs", "varbi-mchs", "varbi-shh"]) {
    assert.ok(byKey(key), key);
    assert.equal(byKey(key).kind, "varbi");
  }
  for (const key of ["varbi-hig", "varbi-ju"]) assert.equal(byKey(key).kind, "varbi");
  for (const key of ["chalmers", "liu", "oru", "mau", "ltu", "bth", "slu", "mdu", "sh", "hb", "his", "gih", "sse", "lnu", "du"]) assert.ok(byKey(key), key);
  const keys = SOURCES.map((s) => s.key);
  assert.equal(new Set(keys).size, keys.length, "source keys are unique");
});

const ltuHtml = `
<table><thead><tr><th id='col-1'>Open positions <i></i></th><th id='col-6'>Application Deadline <i></i></th><th id='col-3'>refNo <i></i></th><th id='col-11'>Organization unit level 1 <i></i></th></tr></thead>
<tbody>
<tr> <td><a href='https://web103.reachmee.com/ext/I003/583/job?site=5&lang=UK&validator=abc&job_id=10843' class='btn btn-link'>Doktorand i robotik och artificiell intelligens</a> </td> <td><span class='show-mobile'>Application Deadline:</span><span data-order="1" style="display:none">2027-01-11</span> 11/01/2027</td> <td>6513-2026</td> <td>Ph D Students</td></tr>
<tr> <td><a href='https://web103.reachmee.com/ext/I003/583/job?site=5&lang=UK&validator=abc&job_id=10316' class='btn btn-link'>Studentambassadör, timanställd vid behov</a> </td> <td><span data-order="1" style="display:none">2027-05-31</span> 31/05/2027</td> <td>3416–2026</td> <td>Tech/Admin staff</td></tr>
<tr> <td><a href='https://web103.reachmee.com/ext/I003/583/job?site=5&lang=UK&validator=abc&job_id=10500' class='btn btn-link'>Forskare i musikalisk gestaltning</a> </td> <td><span data-order="1" style="display:none">2027-01-04</span> 04/01/2027</td> <td>6248-2026</td> <td>Teachers and researchers</td></tr>
</tbody></table>`;

test("parseReachmee maps columns from the header and counts every valid listing", () => {
  const stats = {};
  const rows = parseReachmee(ltuHtml, byKey("ltu"), stats);
  assert.equal(stats.listings, 3);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].source_id, "10843");
  assert.equal(rows[0].type, "phd");
  assert.equal(rows[0].deadline, "2027-01-11");
  assert.equal(rows[0].reference_no, "6513-2026");
  assert.equal(rows[0].city, "Luleå");
  assert.equal(rows[0].university, "Luleå University of Technology");
  assert.equal(rows[1].type, "researcher");
  const bthHtml = `<table><thead><tr><th>Job Title</th><th>Deadline</th></tr></thead><tbody><tr><td><a href='https://web106.reachmee.com/ext/I002/1363/job?site=8&amp;lang=UK&amp;job_id=1415'>PhD student in signal processing</a></td><td><span style="display:none">2027-01-31</span> 31/01/2027</td></tr></tbody></table>`;
  const bth = parseSource(bthHtml, byKey("bth"));
  assert.equal(bth.length, 1);
  assert.equal(bth[0].reference_no, null);
  assert.equal(bth[0].apply_url, "https://web106.reachmee.com/ext/I002/1363/job?site=8&lang=UK&job_id=1415");
});

test("parseVarbi counts listings that are not PhD/postdoc/researcher roles", () => {
  const stats = {};
  parseVarbi(varbiHtml, byKey("varbi-uu"), stats);
  assert.equal(stats.listings, 3);
});

test("fetchAllListings: zero matching roles is ok, zero listings is a markup error", async () => {
  const adminOnly = `<table><tr><td><a href="https://hh.varbi.com/en/what:job/jobID:1/">Ekonomiadministratör</a></td><td>Halmstad</td><td>HR</td><td>2099-01-10</td></tr></table>`;
  const fakeFetch = async (url) => ({
    ok: true,
    status: 200,
    text: async () => (url.includes("hh.varbi.com") ? adminOnly : "<html>new markup</html>"),
  });
  const r = await fetchAllListings(fakeFetch, "2026-12-19");
  assert.ok(r.okSources.includes("varbi-hh"));
  assert.equal(r.perSource["varbi-hh"], 0);
  assert.ok(!r.okSources.includes("varbi-uu"));
  assert.match(r.errors.find((e) => e.source === "varbi-uu").message, /no listings/);
});

test("buildPruneStatement prunes expired rows and withdrawn rows of ok sources in one query", () => {
  assert.deepEqual(buildPruneStatement([], "2026-12-19"), { sql: "DELETE FROM jobs WHERE deadline < ?", binds: ["2026-12-19"] });
  const p = buildPruneStatement(["varbi-uu", "kth"], "2026-12-19");
  assert.equal(p.sql, "DELETE FROM jobs WHERE deadline < ? OR (last_seen < ? AND source IN (?, ?))");
  assert.deepEqual(p.binds, ["2026-12-19", "2026-12-19", "varbi-uu", "kth"]);
});

test("buildUpsertSql escapes quotes and emits one statement per source", () => {
  const rows = [
    {
      source: "varbi-uu",
      source_id: "42",
      title: "PhD in O'Brien's Lab; Data & Society",
      type: "phd",
      university: "Uppsala University",
      department: "Dept",
      city: "Uppsala",
      field: "Social sciences",
      deadline: "2027-01-01",
      published_on: null,
      reference_no: null,
      apply_url: "https://example.com/job/42",
      source_url: "https://uu.varbi.com/en/",
    },
  ];
  const sql = buildUpsertSql(rows, "2026-12-06", "varbi-uu");
  assert.ok(sql.startsWith("INSERT INTO jobs"));
  assert.ok(sql.includes("O''Brien''s Lab; Data & Society"));
  assert.ok(sql.includes("ON CONFLICT(source, source_id) DO UPDATE"));
  assert.ok(!sql.endsWith(";"));
  assert.equal(buildUpsertSql(rows, "2026-12-06", "kth"), null);
});

test("donateHref accepts only https URLs and blanks everything else", () => {
  assert.equal(donateHref("https://ko-fi.com/example"), "https://ko-fi.com/example");
  assert.equal(donateHref("  https://buy.stripe.com/abc  "), "https://buy.stripe.com/abc");
  assert.equal(donateHref(""), "");
  assert.equal(donateHref(undefined), "");
  assert.equal(donateHref("http://ko-fi.com/example"), "");
  assert.equal(donateHref("javascript:alert(1)"), "");
});

test("jobPostingLd labels researcher roles and sitemap lists /support", () => {
  const ld = jobPostingLd({ title: "Researcher in health economics", type: "researcher", university: "Uppsala University", department: "", city: "Uppsala", deadline: "2026-12-28", first_seen: "2026-12-19", apply_url: "https://uu.varbi.com/en/what:job/jobID:1/" });
  assert.match(ld.description, /^Researcher position at Uppsala University/);
  assert.ok(buildSitemapXml([], "2026-12-19").includes("<loc>https://studysweden.pages.dev/support</loc>"));
});

test("parseVarbiApi reads the public Varbi JSON:API and skips items without a deadline", () => {
  const json = JSON.stringify({
    data: [
      { id: "998762", attributes: { reference: "2026/86", translations: { texts: { title: "Postdoc Position in Management Control", organization: "Department of Accounting", placement: "Stockholm" } }, dates: { deadline: "2027-01-08T23:59:59+01:00" } }, links: { ad_rendered: "https://hhs.varbi.com/en/what:job/jobID:998762/type:job/where:4/apply:1" } },
      { id: "878378", attributes: { translations: { texts: { title: "Research Assistants and Teaching Assistants" } }, dates: { deadline: null } }, links: { ad_rendered: "https://hhs.varbi.com/en/what:job/jobID:878378/" } },
      { id: "1003020", attributes: { translations: { texts: { title: "AV classroom support technician" } }, dates: { deadline: "2027-01-08T23:59:59+01:00" } }, links: { ad_rendered: "https://hhs.varbi.com/en/what:job/jobID:1003020/" } },
    ],
  });
  const stats = {};
  const rows = parseVarbiApi(json, byKey("sse"), stats);
  assert.equal(stats.listings, 2);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].type, "postdoc");
  assert.equal(rows[0].deadline, "2027-01-08");
  assert.equal(rows[0].department, "Department of Accounting");
  assert.equal(rows[0].reference_no, "2026/86");
  assert.deepEqual(parseVarbiApi("nope", byKey("sse")), []);
});

test("parseJobtech dedupes per rmjob, strips utm params and keeps the employer's link", () => {
  const hit = (id, headline, rmjob, municipality) => ({
    id, headline, application_deadline: "2027-01-23T23:59:59", workplace_address: { municipality },
    application_details: { url: `https://lnu.se/mot-linneuniversitetet/jobba-hos-oss/lediga-jobb/?rmpage=job&rmjob=${rmjob}&utm_medium=talentech_publishing&utm_source=jobtip` },
  });
  const json = JSON.stringify({ hits: [hit("1", "Postdoktor i skogshälsa", 9389, "Växjö"), hit("2", "Universitetsjurist", 9340, "Kalmar"), hit("3", "Universitetsjurist", 9340, "Växjö")] });
  const stats = {};
  const rows = parseJobtech(json, byKey("lnu"), stats);
  assert.equal(stats.listings, 2);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].source_id, "9389");
  assert.equal(rows[0].city, "Växjö");
  assert.equal(rows[0].apply_url, "https://lnu.se/mot-linneuniversitetet/jobba-hos-oss/lediga-jobb/?rmpage=job&rmjob=9389");
});

test("parseDu reads Dalarna's vacancy block (entities, time datetime, city)", () => {
  const html = `<div class="vacantpositions-item"><a href="/sv/om-oss/jobba-hos-oss/vara-lediga-jobb/ledig-tjanst/?job=2806">Forskare i byggteknik med inriktning mot &#229;terbruk</a><div class="vacantpositions-area"><div>Ans&#246;k senast: <time datetime='2026-12-27 23:59:00'>27 dec 2026</time></div><div>Placeringsort: Borl&#228;nge</div></div></div>
<div class="vacantpositions-item"><a href="/sv/om-oss/jobba-hos-oss/vara-lediga-jobb/ledig-tjanst/?job=2772">Universitetslektor i pedagogiskt arbete</a><div class="vacantpositions-area"><div>Ans&#246;k senast: <time datetime='2026-12-21 23:59:00'>21 dec 2026</time></div><div>Placeringsort: Falun</div></div></div>`;
  const stats = {};
  const rows = parseDu(html, byKey("du"), stats);
  assert.equal(stats.listings, 2);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, "Forskare i byggteknik med inriktning mot återbruk");
  assert.equal(rows[0].type, "researcher");
  assert.equal(rows[0].deadline, "2026-12-27");
  assert.equal(rows[0].city, "Borlänge");
  assert.equal(rows[0].apply_url, "https://www.du.se/sv/om-oss/jobba-hos-oss/vara-lediga-jobb/ledig-tjanst/?job=2806");
  assert.equal(byKey("du").request.method, "POST");
});

test("classifyType: audit fixes — research specialists kept, doctoral admin roles dropped", () => {
  assert.equal(classifyType("Research Specialist in Experimental Cancer Biology"), "researcher");
  assert.equal(classifyType("Forskningsspecialist i bioinformatik inom 3D-genomik"), "researcher");
  assert.equal(classifyType("Research Assistant position in biomedical engineering with focus on laboratory automation"), "researcher");
  assert.equal(classifyType("Research assistant in public administration"), "researcher");
  assert.equal(classifyType("Doktorandombud till Sveriges lantbruksuniversitet (SLU)"), null);
  assert.equal(classifyType("Doktorand i vårdvetenskap med inriktning mot sjuksköterskans roll"), "phd");
  assert.equal(classifyType("Forskningssköterska inom diabetesforskning"), null);
});

test("JobPosting: summer deadlines use +02:00 and researcher roles carry no employment type", () => {
  const ld = jobPostingLd({ title: "Researcher in hydrology", type: "researcher", university: "Uppsala University", department: "", city: "Uppsala", deadline: "2027-06-15", first_seen: "2027-05-01", apply_url: "https://uu.varbi.com/en/what:job/jobID:2/" }, null);
  assert.equal(ld.validThrough, "2027-06-15T23:59:59+02:00");
  assert.ok(!("employmentType" in ld));
  assert.ok(!("sameAs" in ld.hiringOrganization));
});

test("sitemap lists a university page per university with open jobs, dated by its newest job", () => {
  const xml = buildSitemapXml(
    [
      { slug: "a", university: "Uppsala University", first_seen: "2026-12-01" },
      { slug: "b", university: "Uppsala University", first_seen: "2026-12-10" },
      { slug: "c", university: "Lund University", first_seen: "2026-12-05" },
      { slug: "d", university: "Not On The Board", first_seen: "2026-12-05" },
    ],
    "2026-12-20"
  );
  assert.ok(xml.includes("<loc>https://studysweden.pages.dev/universities/uppsala-university</loc><lastmod>2026-12-10</lastmod>"));
  assert.ok(xml.includes("<loc>https://studysweden.pages.dev/universities/lund-university</loc><lastmod>2026-12-05</lastmod>"));
  assert.ok(!xml.includes("not-on-the-board"));
});
