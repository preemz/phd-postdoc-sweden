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
  buildUpsertSql,
  slugify,
} from "../src/ingest.js";
import { daysLeft, daysLeftText, safeHref, jobPostingLd, buildSitemapXml, faqLd } from "../src/index.js";

const byKey = (key) => SOURCES.find((s) => s.key === key);

test("classifyType: postdoc wins, phd detected in EN and SV, other roles dropped", () => {
  assert.equal(classifyType("Postdoctoral position in Mathematics"), "postdoc");
  assert.equal(classifyType("Postdoktor inom området hälsa"), "postdoc");
  assert.equal(classifyType("PhD student in plant demography"), "phd");
  assert.equal(classifyType("Doktorand i datavetenskap"), "phd");
  assert.equal(classifyType("Doctoral student in Marine Science"), "phd");
  assert.equal(classifyType("Professor of Film Studies"), null);
  assert.equal(classifyType("Senior Lecturer in Hindi"), null);
  assert.equal(classifyType("Research assistant in protein biochemistry"), null);
});

test("classifyField picks a field from title and department keywords", () => {
  assert.match(classifyField("PhD in Computational Oncology, Department of Oncology-Pathology"), /Life sciences/);
  assert.match(classifyField("Doctoral student in Computer Science"), /Mathematics & computer science/);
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
    "https://uu.varbi.com/en/"
  );
  assert.equal(ld["@type"], "JobPosting");
  assert.equal(ld.validThrough, "2027-01-18T23:59:59Z");
  assert.equal(ld.datePosted, "2026-12-06");
  assert.equal(ld.employmentType, "FULL_TIME");
  assert.equal(ld.hiringOrganization.name, "Uppsala University");
  assert.equal(ld.hiringOrganization.sameAs, "https://uu.varbi.com/en/");
  assert.equal(ld.jobLocation.address.addressCountry, "SE");
  assert.equal(ld.identifier.value, "UFV-PA 2026/1234");
  assert.ok(!("baseSalary" in ld));
});

test("buildSitemapXml lists static pages and job URLs on the canonical host", () => {
  const xml = buildSitemapXml([{ slug: "varbi-uu-985215", last_seen: "2026-12-06", first_seen: "2026-12-01" }], "2026-12-06");
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes("<loc>https://studysweden.pages.dev/</loc>"));
  assert.ok(xml.includes("<loc>https://studysweden.pages.dev/job/varbi-uu-985215</loc><lastmod>2026-12-06</lastmod>"));
  assert.ok(xml.includes("<loc>https://studysweden.pages.dev/about</loc>"));
});

test("faqLd mirrors the visible FAQ questions", () => {
  const ld = faqLd();
  assert.equal(ld["@type"], "FAQPage");
  assert.equal(ld.mainEntity.length, 5);
  assert.match(ld.mainEntity[0].name, /How do I apply for a PhD/);
  assert.match(ld.mainEntity[1].acceptedAnswer.text, /salaried employment/);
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
  for (const key of ["varbi-kau", "varbi-miun", "varbi-hv"]) {
    assert.ok(byKey(key), key);
    assert.equal(byKey(key).kind, "varbi");
  }
  for (const key of ["chalmers", "liu", "oru", "mau"]) assert.ok(byKey(key), key);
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
