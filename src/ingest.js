// Ingestion for official Swedish university vacancy lists.
//
// Sources (all server-rendered list pages, no login, no API key):
//   - Varbi recruitment portals: Uppsala, Stockholm University, Umeå,
//     Karolinska Institutet, Lund, Karlstad, Mid Sweden, University West,
//     Halmstad, Kristianstad, Swedish Defence University, Marie Cederschiöld,
//     Sophiahemmet, Gävle, Jönköping. Same table markup for every Varbi tenant: title link
//     (what:job/jobID:N), city, department, deadline (YYYY-MM-DD).
//   - KTH: kth.se/lediga-jobb table. Title link /lediga-jobb/<id>, city,
//     department, "Sista ansökningsdag : YYYY-MM-DD".
//   - University of Gothenburg: gu.se/en/vacancies table linking to ReachMee
//     job pages (rmjob=N). Deadline and reference number are in the row text.
//   - Chalmers: ReachMee list (ext/I003/304) table rows linking to
//     .../job?...&job_id=N; deadline cell carries a hidden ISO date span.
//   - Luleå, Blekinge Institute of Technology, SLU, Mälardalen, Södertörn,
//     Borås, Skövde, GIH: the same ReachMee "main" list markup with different
//     columns, read by the header-driven parseReachmee (title link, hidden ISO
//     deadline, optional city / department / refNo columns).
//   - Stockholm School of Economics: Varbi's public jobs API (JSON:API,
//     filtered by organization id) — its Varbi site is a career-page layout.
//   - Linnaeus University: lnu.se answers bots with a challenge page, so its
//     ads come from Platsbanken (Swedish Public Employment Service) via the
//     public JobTech search API, filtered by LNU's organisation number; apply
//     links still point at LNU's own ReachMee posting.
//   - Dalarna University: du.se vacancy block, served by a form POST.
//   - Linköping University: liu.se JSON listings API used by its own
//     vacancies page (rows: title, deadline, employment, ref, city,
//     department, category, job URL).
//   - Örebro University: oru.se/english/career/available-positions cards
//     linking to job/?jid=N; deadline inside the card text.
//   - Malmö University: mau.se/en/about-us/job-offers/current-vacancies
//     cards linking to ReachMee (ext/I005/1015, rmjob=N); deadline as
//     "Last day to apply: DD Month YYYY" inside the card text.
//
// Only PhD / doctoral, postdoc and researcher titles (researcher, forskare,
// research assistant / forskningsassistent, research fellow …) are kept.
// Everything else (professors, lecturers, admin, research engineers,
// technicians) is dropped here, at ingest.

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
    key: "varbi-hh",
    kind: "varbi",
    university: "Halmstad University",
    listUrl: "https://hh.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://hh.varbi.com/en/",
  },
  {
    key: "varbi-hkr",
    kind: "varbi",
    university: "Kristianstad University",
    listUrl: "https://hkr.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://hkr.varbi.com/en/",
  },
  {
    key: "varbi-fhs",
    kind: "varbi",
    university: "Swedish Defence University",
    listUrl: "https://fhs.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://fhs.varbi.com/en/",
  },
  {
    key: "varbi-mchs",
    kind: "varbi",
    university: "Marie Cederschiöld University",
    listUrl: "https://mchs.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://mchs.varbi.com/en/",
  },
  {
    key: "varbi-shh",
    kind: "varbi",
    university: "Sophiahemmet University",
    listUrl: "https://shh.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://shh.varbi.com/en/",
  },
  {
    key: "varbi-hig",
    kind: "varbi",
    university: "University of Gävle",
    listUrl: "https://hogskolanigavle.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://www.hig.se/om-hogskolan/jobba-med-oss/lediga-jobb",
  },
  {
    key: "varbi-ju",
    kind: "varbi",
    university: "Jönköping University",
    listUrl: "https://ju.varbi.com/en/?s=1&o=4&ss=2&os=1",
    vacanciesUrl: "https://ju.se/om-oss/jobba-pa-jonkoping-university/lediga-anstallningar",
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
    key: "ltu",
    kind: "reachmee",
    university: "Luleå University of Technology",
    city: "Luleå",
    listUrl:
      "https://web103.reachmee.com/ext/I003/583/main?site=5&validator=68a0c61034f021baa4299701b2dc5325&lang=UK",
    vacanciesUrl: "https://www.ltu.se/en/about-the-university/work-with-us/job-vacancies",
  },
  {
    key: "bth",
    kind: "reachmee",
    university: "Blekinge Institute of Technology",
    city: "Karlskrona",
    listUrl:
      "https://web106.reachmee.com/ext/I002/1363/main?site=8&validator=62a6a4796cc0941a5d5b4b3a1358c097&lang=UK",
    vacanciesUrl: "https://www.bth.se/english/about-bth/work-at-bth/vacancies",
  },
  {
    key: "slu",
    kind: "reachmee",
    university: "Swedish University of Agricultural Sciences (SLU)",
    city: "Uppsala",
    listUrl:
      "https://web103.reachmee.com/ext/I017/1114/main?site=6&validator=107666e3b6b77a48547b7422cbb04714&lang=UK",
    vacanciesUrl: "https://www.slu.se/en/about-slu/work-at-slu/jobs-and-vacancies/",
  },
  {
    key: "mdu",
    kind: "reachmee",
    university: "Mälardalen University",
    city: "Västerås",
    listUrl:
      "https://web103.reachmee.com/ext/I018/1151/main?site=6&validator=b794921ef43b510ae6e5f2dee2761c1b&lang=UK",
    vacanciesUrl: "https://www.mdu.se/om-mdu/jobba-med-oss/lediga-jobb",
  },
  {
    key: "sh",
    kind: "reachmee",
    university: "Södertörn University",
    city: "Huddinge",
    listUrl:
      "https://web103.reachmee.com/ext/I007/532/main?site=2&validator=db55b3bb220694127f9ed38614bcc83c&lang=UK",
    vacanciesUrl: "https://www.sh.se/om-oss/det-har-ar-sodertorns-hogskola/lediga-jobb",
  },
  {
    key: "hb",
    kind: "reachmee",
    university: "University of Borås",
    city: "Borås",
    listUrl:
      "https://web103.reachmee.com/ext/I009/946/main?site=6&validator=418b5d8a8a47f8e5f42f5bf9adbb3d86&lang=SE",
    vacanciesUrl: "https://www.hb.se/om-hogskolan/jobba-hos-oss/lediga-anstallningar/",
  },
  {
    key: "his",
    kind: "reachmee",
    university: "University of Skövde",
    city: "Skövde",
    listUrl:
      "https://web103.reachmee.com/ext/I018/1133/main?site=6&validator=8fa47ce99216d10702c2d91009b4da66&lang=UK",
    vacanciesUrl: "https://www.his.se/mot-hogskolan/jobba-hos-oss/lediga-jobb/",
  },
  {
    key: "gih",
    kind: "reachmee",
    university: "The Swedish School of Sport and Health Sciences (GIH)",
    city: "Stockholm",
    listUrl:
      "https://web103.reachmee.com/ext/I006/1256/main?site=6&validator=cdf89f6f3bbd79d65ccb9417419334c3&lang=SE",
    vacanciesUrl: "https://www.gih.se/english/about-gih/work-at-gih",
  },
  {
    key: "sse",
    kind: "varbi-api",
    university: "Stockholm School of Economics",
    listUrl:
      "https://api.varbi.com/v1/jobs?visibility=PUBLIC&sort=deadline&limit=100&filter%5Borganization%5D=666",
    vacanciesUrl: "https://jobs.hhs.se/job-vacancies",
  },
  {
    key: "lnu",
    kind: "jobtech",
    university: "Linnaeus University",
    listUrl: "https://jobsearch.api.jobtechdev.se/search?employer=2021006271&limit=100",
    vacanciesUrl: "https://lnu.se/mot-linneuniversitetet/jobba-hos-oss/lediga-jobb/",
  },
  {
    key: "du",
    kind: "du",
    university: "Dalarna University",
    listUrl: "https://www.du.se/block/VacantPositions/GetVacantPositions",
    request: {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "language=sv&viewExtraText=False&isInternal=False",
    },
    vacanciesUrl: "https://www.du.se/sv/om-oss/jobba-hos-oss/vara-lediga-jobb/",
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

const PHD_RE = /ph\.?\s?d|doctoral|doktorand|forskarstuderande/i;
const POSTDOC_RE = /postdoc|postdoktor|post-doctoral|postdoctoral|posdoc|posdoktor/i;
// Researcher roles: researcher / forskare (incl. senior-, gäst-, junior-),
// research fellow / associate / scientist / specialist (forskningsspecialist),
// research assistant / forskningsassistent / forskarassistent, staff scientist.
const RESEARCHER_RE = /\bresearchers?\b|forskare\b|research (?:fellow|associate|scientist|assistant|specialist)s?\b|forskningsassistent|forskarassistent|forskningsspecialist|staff scientist/i;
// Titles that are senior/teaching roles even when the ad mentions a PhD.
const EXCLUDE_RE = /assistant professor|associate professor|professor|lecturer|lektor|adjunkt|amanuens/i;
// "Doctoral …" titles that are admin roles (doktorandombud = doctoral
// students' ombudsman, coordinators/administrators of doctoral education).
const PHD_STAFF_RE = /ombud|samordnare|coordinators?\b|koordinator|\badministrat(?:or|ör)s?\b|handl[aä]ggare|\bofficers?\b/i;
// "Research …" titles that are support staff rather than research jobs.
// Whole role words only: "biomedical engineering" or "public administration"
// in a research assistant title must not drop it.
const RESEARCH_STAFF_RE = /\bengineers?\b|ingenj[oö]r|coordinators?\b|koordinator|\badministrat(?:or|ör)s?\b|handl[aä]ggare|\bofficers?\b|\badvis[eo]rs?\b|r[aå]dgivare|\bmanagers?\b|chef\b|\bnurses?\b|sjuksk[oö]terska|secretary|sekreterare|technicians?\b|tekniker\b/i;

export const TYPES = ["phd", "postdoc", "researcher"];

export function classifyType(title) {
  if (POSTDOC_RE.test(title)) return "postdoc";
  if (EXCLUDE_RE.test(title)) return null;
  if (PHD_RE.test(title)) return PHD_STAFF_RE.test(title) ? null : "phd";
  if (RESEARCHER_RE.test(title) && !RESEARCH_STAFF_RE.test(title)) return "researcher";
  return null;
}

// Ordered keyword rules (EN + SV), first match wins. The five computing fields
// come first, so "machine learning for cancer genomics" or "AI for software
// engineering" is filed under computing rather than the domain it serves.
// Chemistry runs before Life sciences so "Microbial Chemistry" lands there;
// biochemistry and geochemistry are left to Life sciences and Earth. Short
// stems carry word boundaries where they hide inside other words ("sea" in
// "researcher", "ecology" in "gynaecology", "informatik" in "bioinformatik").
// Most other rules need whole words ("sea", "art", "law"), because inside
// other words they matched things like "re-sea-rcher" and "st-art".
const FIELD_RULES = [
  ["Software engineering", /software engineering|programvaruteknik|mjukvaruteknik|mjukvaruutveckling|programvaruutveckling|software development|systemutveckling|requirements engineering|kravhantering|devops|software testing|programvarutestning/i],
  ["AI & machine learning", /machine learning|maskininl[aä]rning|deep learning|djupinl[aä]rning|artificial intelligence|artificiell(?:a)? intelligens|\bAI(?![a-zåäö])|generative ai|large language model|language models?\b|\bLLMs?\b|neural networks?|neurala n[aä]tverk|neuro-?symbolic|neurosymbol|computer vision|datorseende|reinforcement learning|natural language processing|\bNLP\b|text mining/i],
  ["Data science & statistics", /data science|statisti|bayesian|bayesiansk|big data|data analytics|dataanalys/i],
  ["Computer science", /computer science|datavetenskap|datalogi|datateknik|computer engineering|computer and systems sciences|data- och systemvetenskap|(?<!bio)informati(?:k|cs)|information technology|informationsteknik|algorithm|algoritm|theoretical computer|formal verification|formell verifiering|formellt verifierad|formal methods?|formella metoder|theorem prov|formali[sz]ation|automated reasoning|cryptograph|kryptograf|cyber|distributed systems|distribuerade system|human-computer|m[aä]nniska-dator|interaction design|interaktionsdesign|scientific computing|high-performance comput|h[oö]gpresterande ber[aä]kning|quantum comput|kvantdator|programming|programmering|compiler|database|databas|data management|computer network|datorn[aä]tverk|computational linguistics|datorlingvistik|spr[aå]kteknologi|language technology|software|programvar|mjukvar|\bcomputing\b|\bcomputers?\b/i],
  ["Mathematics", /mathemat|matematik|algebra|geometr|topolog|number theory|talteori|differential equation|differentialekvation|combinatori|kombinatori|probability theory|sannolikhetsteori|harmonic analysis|functional analysis|numerical analysis|numerisk analys/i],
  ["Chemistry", /(?<!bio|geo)kemi(?:sk|teknik|\b)|(?<!bio|geo)chemi(?:stry|cal)|organometallic|electrolyte|cellulos/i],
  ["Life sciences & medicine", /medic|klinisk|clinical|cancer|tum[oö]r|immun|neuro|genet|genom|\bDNA\b|\bRNA\b|mitochond|protein|proteom|biomed|biolog|biology|bioinformat|farmak|pharm|patient|h[aä]lsa|disease|sjukdom|brain|microb|mikrob|bacteri|bakteri|\bvirus|biochem|biokemi|molekyl|(?<!ex)cell(?!ulo)|stem cell|psykolog|psycholog|fysiolog|physiolog|adipocyte|oncolog|onkolog|obstetri|gyn(?:a)?ecolog|gynekolog|gerontolog|geriatri|epidemiolog|(?<!(?:power|nuclear|treatment|process|pilot) )\bplants?\b|\bv[aä]xt(?!basera)|zoolog|biotechnolog|bioteknik|h[aä]lso|psykiatri|psychiatr|osteopor|diabet|cardio|kardio|metabol|glycem|\bdiet\b|nutrition|receptor|omv[aå]rdnad|nursing|odontolog|oral health|dental|tandv[aå]rd|farma|l[aä]kar/i],
  ["Physics, materials & engineering", /fysik|physics|engineering|teknik|material|energy|energi|electrical|electric|elektro|elektri|electronic|elektronik|eln[aä]t|power grid|power systems?|kraftsystem|elkraft|vindkraft|wind power|omriktar|drivsystem|automation|mekanik|mechanic|thermal|termisk|heat transfer|v[aä]rme[oö]verf[oö]ring|photon|fusion|plasma|battery|batteri|fluid|struktur|structural|space physics|astrophys|astronom|planet formation|exoplanet|rymd|spacecraft|avioni[ck]|radar|reglerteknik|reglerteori|automatic control|control theory|robot|signal processing|signalbehandling|thin film|tunnfilm|nano|microtechnolog|mikroteknik|circuit|fj[aä]rrv[aä]rme|district heating|microgrid|\bgrids?\b|h[aå]llfasthet|solar|sol(?:hybrid|cell|energi|kraft)/i],
  ["Earth, environment & climate", /earth|geolog|geokemi|geochem|climate|klimat|(?<!(?:security|learning|work|working|digital|media) )environment|naturv[aå]rd|conservation|milj[oö]|marine|ocean|arctic|geografi|geograph|\becolog|ekologi|sustainab|h[aå]llbar|\bsea(?:s|floor|bed)?\b|\bhav(?!e)|\bsoil\b|\bmark(?:ens)?\b|forest|skog|agricult|jordbruk|lantbruk|water|vatten|hydrolog|atmosf[aä]r|atmospher|fj[aä]rranalys|remote sensing|pollinat|landscape|landskap|food systems?|resilience cent/i],
  ["Economics & business", /ekonom|economics|business|f[oö]retag|management|finans|finance|marknadsf|marketing|entrepren|innovation|organi[sz]ation|econom|ledarskap|leadership/i],
  ["Social sciences", /sociolog|sociology|polit|psykolog|psycholog|education|pedagog|social|urban|regional|ethnolog|etnolog|information studies|informationsvetenskap|kriminolog|criminolog|demograph|migration|genus|gender|\blaw\b|jurid|r[aä]tt|intervention|public health|folkh[aä]lsa|\bwar\b|krigsvetenskap|peace|fredsforskning|conflict|konflikt|human rights|\bmedia\b|medie|communication studies|journalis|terroris|statsvetenskap|arbetslivsvetenskap|teach|l[aä]rar|didakti|undervisning/i],
  ["Humanities", /histor|history|filosofi|philosophy|spr[aå]k|language|linguist|litteratur|literature|teolog|theolog|archaeolog|arkeolog|music|musik|\bfilm\b|konst|\barts?\b|religion|philosoph|\benglish\b|engelska|multiling|flerspr[aå]k|pragmatic|pragmatik|viking/i],
];

// The five computing fields share one entry in the board's field filter, so
// a visitor can pick the whole group or one subfield.
export const FIELD_GROUPS = [
  {
    name: "Computer science & mathematics",
    fields: ["AI & machine learning", "Computer science", "Data science & statistics", "Software engineering", "Mathematics"],
  },
];
// Every stored field value, in rule order, plus the fallback.
export const FIELDS = [...FIELD_RULES.map(([field]) => field), "Interdisciplinary"];
// The old single label, so bookmarked filter links still work.
export const FIELD_ALIASES = { "Mathematics & computer science": "Computer science & mathematics" };

function firstField(text) {
  if (!text) return null;
  for (const [field, re] of FIELD_RULES) {
    if (re.test(text)) return field;
  }
  return null;
}

// The title decides; the department name is only a fallback, because names
// like "Department of Mathematics (incl. Math. Statistics)" or "Teachers and
// researchers" say little about the position itself.
export function classifyField(title, department = "") {
  return firstField(title) || firstField(department) || "Interdisciplinary";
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
  "varbi-hh": ["Halmstad University", "Högskolan i Halmstad"],
  "varbi-hkr": ["Kristianstad University", "Högskolan Kristianstad"],
  "varbi-fhs": ["Swedish Defence University", "Försvarshögskolan"],
  "varbi-mchs": ["Marie Cederschiöld University", "Marie Cederschiöld högskola"],
  "varbi-shh": ["Sophiahemmet University", "Sophiahemmet Högskola"],
  "varbi-hig": ["University of Gävle", "Högskolan i Gävle"],
  "varbi-ju": ["Jönköping University", "Högskolan i Jönköping"],
  ltu: ["Luleå University of Technology", "Luleå tekniska universitet"],
  bth: ["Blekinge Institute of Technology", "Blekinge Tekniska Högskola"],
  slu: ["Swedish University of Agricultural Sciences", "Sveriges lantbruksuniversitet", "SLU"],
  mdu: ["Mälardalen University", "Mälardalens universitet"],
  sh: ["Södertörn University", "Södertörns högskola"],
  hb: ["University of Borås", "Högskolan i Borås"],
  his: ["University of Skövde", "Högskolan i Skövde"],
  gih: ["The Swedish School of Sport and Health Sciences", "Gymnastik- och idrottshögskolan", "GIH"],
  sse: ["Stockholm School of Economics", "Handelshögskolan i Stockholm"],
  lnu: ["Linnaeus University", "Linnéuniversitetet"],
  du: ["Dalarna University", "Högskolan Dalarna"],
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

const NAMED_ENTITIES = {
  nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'",
  aring: "å", auml: "ä", ouml: "ö", Aring: "Å", Auml: "Ä", Ouml: "Ö",
  eacute: "é", Eacute: "É", egrave: "è", uuml: "ü", Uuml: "Ü", oslash: "ø", Oslash: "Ø",
  aelig: "æ", AElig: "Æ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”",
};

export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return Object.hasOwn(NAMED_ENTITIES, e) ? NAMED_ENTITIES[e] : m;
  });
}

export function stripTags(s) {
  return decodeEntities(s.replace(/<[^>]+>/g, " "))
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

export function parseVarbi(htmlText, source, stats = {}) {
  stats.listings = 0;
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
    stats.listings++;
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
      field: classifyField(title, department),
      deadline,
      published_on: null,
      reference_no: null,
      apply_url: absolutize(link[1], source.listUrl),
      source_url: source.listUrl,
    });
  }
  return out;
}

export function parseKth(htmlText, source, stats = {}) {
  stats.listings = 0;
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
    stats.listings++;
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
      field: classifyField(title, department),
      deadline,
      published_on: null,
      reference_no: null,
      apply_url: absolutize(link[1], source.listUrl),
      source_url: source.listUrl,
    });
  }
  return out;
}

export function parseGu(htmlText, source, stats = {}) {
  stats.listings = 0;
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
    stats.listings++;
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
export function parseChalmers(htmlText, source, stats = {}) {
  stats.listings = 0;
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
    stats.listings++;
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
      field: classifyField(title, department),
      deadline,
      published_on: null,
      reference_no: /^\d{6,}$/.test(cells[0] || "") ? cells[0] : null,
      apply_url: link[1].replace(/&amp;/g, "&"),
      source_url: source.listUrl,
    });
  }
  return out;
}

// Generic ReachMee "main" list (Luleå, BTH, SLU, Mälardalen, Södertörn, Borås,
// Skövde, GIH): same table markup as Chalmers but tenant-specific columns, so
// columns are located from the <thead> labels (EN or SV). Title = the job_id
// link; deadline = hidden ISO span in the deadline cell ("Application
// deadline", "Last application date", "Published to" — ReachMee's unpublish
// date is the closing date — or "Sista ansökningsdag"); city, department and
// reference number come from their columns when the tenant shows them.
export function parseReachmee(htmlText, source, stats = {}) {
  stats.listings = 0;
  const out = [];
  const seen = new Set();
  const thead = htmlText.match(/<thead[^>]*>([\s\S]*?)<\/thead>/)?.[1] || "";
  const headers = [...thead.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => stripTags(m[1]).toLowerCase());
  const col = (re) => headers.findIndex((h) => re.test(h));
  const deadlineIdx = col(/deadline|sista|application date|publish(?:ed)? to/);
  const refIdx = col(/\bref/);
  const cityIdx = col(/^(?:city|ort|placeringsort|location)\b/);
  const deptIdx = col(/organi[sz]ation unit|department|institution|faculty|fakultet/);
  for (const rowMatch of htmlText.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const row = rowMatch[1];
    const link = row.match(/href=['"]([^'"]*reachmee\.com\/ext\/I\d+\/\d+\/job\?[^'"]*job_id=(\d+)[^'"]*)['"]/);
    if (!link) continue;
    const sourceId = link[2];
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    const title = firstAnchor(row);
    const cells = rowCells(row);
    const deadline =
      (deadlineIdx >= 0 ? isoDateIn(cells[deadlineIdx] || "") : null) ||
      cells.slice(1).map(isoDateIn).find(Boolean) ||
      null;
    if (!title || !deadline) continue;
    stats.listings++;
    const type = classifyType(title);
    if (!type) continue;
    const ref = refIdx >= 0 ? (cells[refIdx] || "").trim() : "";
    const department = deptIdx >= 0 ? cleanDept(cells[deptIdx] || "", source.key) : "";
    out.push({
      source: source.key,
      source_id: sourceId,
      title,
      type,
      university: source.university,
      department,
      city: (cityIdx >= 0 && !/^(?:undefined|-)?$/i.test(cells[cityIdx] || "") && cells[cityIdx]) || source.city || "",
      field: classifyField(title, department),
      deadline,
      published_on: null,
      reference_no: ref || null,
      apply_url: decodeEntities(link[1]),
      source_url: source.listUrl,
    });
  }
  return out;
}

// Linköping University listings API: JSON {data: [[title, deadline,
// employment, ref, city, department, ?, category, jobUrl], ...]}.
export function parseLiu(jsonText, source, stats = {}) {
  stats.listings = 0;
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
    stats.listings++;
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
      field: classifyField(title, dept),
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
export function parseOru(htmlText, source, stats = {}) {
  stats.listings = 0;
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
    stats.listings++;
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
export function parseMau(htmlText, source, stats = {}) {
  stats.listings = 0;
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
    stats.listings++;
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
      field: classifyField(title, department),
      deadline,
      published_on: null,
      reference_no: null,
      apply_url: m[1].replace(/&amp;/g, "&"),
      source_url: source.listUrl,
    });
  }
  return out;
}

// Varbi public jobs API (JSON:API): data[] with id, attributes.translations.
// texts.{title, organization (department), placement (city)}, attributes.
// dates.deadline ("2027-01-08T23:59:59+01:00" — the Swedish calendar date is
// the first 10 chars) and links.ad_rendered (the official advert).
export function parseVarbiApi(jsonText, source, stats = {}) {
  stats.listings = 0;
  let data;
  try {
    data = JSON.parse(jsonText)?.data;
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out = [];
  const seen = new Set();
  for (const item of data) {
    const id = String(item?.id ?? "");
    const texts = item?.attributes?.translations?.texts || {};
    const title = String(texts.title || "").trim();
    const deadline = String(item?.attributes?.dates?.deadline || "").slice(0, 10);
    const url = String(item?.links?.ad_rendered || "");
    if (!/^\d+$/.test(id) || !title || !/^\d{4}-\d{2}-\d{2}$/.test(deadline) || !/^https:\/\//.test(url)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    stats.listings++;
    const type = classifyType(title);
    if (!type) continue;
    const department = cleanDept(String(texts.organization || ""), source.key);
    out.push({
      source: source.key,
      source_id: id,
      title,
      type,
      university: source.university,
      department,
      city: String(texts.placement || "").trim(),
      field: classifyField(title, department),
      deadline,
      published_on: null,
      reference_no: item?.attributes?.reference ? String(item.attributes.reference) : null,
      apply_url: url,
      source_url: source.vacanciesUrl,
    });
  }
  return out;
}

// JobTech (Platsbanken) search API: hits[] with headline, application_deadline
// ("2027-01-23T23:59:59"), workplace_address.municipality and
// application_details.url (the employer's own posting). One posting can be
// listed once per municipality, so ids come from the employer's ReachMee
// rmjob parameter (fallback: the Platsbanken id) and tracking params are cut.
export function parseJobtech(jsonText, source, stats = {}) {
  stats.listings = 0;
  let hits;
  try {
    hits = JSON.parse(jsonText)?.hits;
  } catch {
    return [];
  }
  if (!Array.isArray(hits)) return [];
  const out = [];
  const seen = new Set();
  for (const hit of hits) {
    const title = String(hit?.headline || "").trim();
    const deadline = String(hit?.application_deadline || "").slice(0, 10);
    let url = String(hit?.application_details?.url || hit?.webpage_url || "");
    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(deadline) || !/^https:\/\//.test(url)) continue;
    try {
      const u = new URL(url);
      for (const k of [...u.searchParams.keys()]) if (k.startsWith("utm_")) u.searchParams.delete(k);
      url = u.toString();
    } catch {
      continue;
    }
    const id = url.match(/[?&]rmjob=(\d+)/)?.[1] || String(hit?.id || "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    stats.listings++;
    const type = classifyType(title);
    if (!type) continue;
    out.push({
      source: source.key,
      source_id: id,
      title,
      type,
      university: source.university,
      department: "",
      city: String(hit?.workplace_address?.municipality || "").trim(),
      field: classifyField(title),
      deadline,
      published_on: null,
      reference_no: null,
      apply_url: url,
      source_url: source.vacanciesUrl,
    });
  }
  return out;
}

// Dalarna University vacancy block: div.vacantpositions-item with a title
// link (?job=N), "Ansök senast: <time datetime='YYYY-MM-DD hh:mm:ss'>" and
// "Placeringsort: <city>".
export function parseDu(htmlText, source, stats = {}) {
  stats.listings = 0;
  const out = [];
  const seen = new Set();
  for (const block of htmlText.split(/<div class="vacantpositions-item">/).slice(1)) {
    const link = block.match(/<a href="([^"]*[?&]job=(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/);
    if (!link) continue;
    const sourceId = link[2];
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    const title = stripTags(link[3]);
    const deadline = block.match(/<time datetime=['"](\d{4}-\d{2}-\d{2})/)?.[1] || null;
    if (!title || !deadline) continue;
    stats.listings++;
    const type = classifyType(title);
    if (!type) continue;
    const city = stripTags(block.match(/Placeringsort:\s*([^<]*)/)?.[1] || "");
    out.push({
      source: source.key,
      source_id: sourceId,
      title,
      type,
      university: source.university,
      department: "",
      city,
      field: classifyField(title),
      deadline,
      published_on: null,
      reference_no: null,
      apply_url: absolutize(decodeEntities(link[1]), "https://www.du.se/"),
      source_url: source.vacanciesUrl,
    });
  }
  return out;
}

export function parseSource(htmlText, source, stats = {}) {
  if (source.kind === "kth") return parseKth(htmlText, source, stats);
  if (source.kind === "gu") return parseGu(htmlText, source, stats);
  if (source.kind === "chalmers") return parseChalmers(htmlText, source, stats);
  if (source.kind === "reachmee") return parseReachmee(htmlText, source, stats);
  if (source.kind === "liu") return parseLiu(htmlText, source, stats);
  if (source.kind === "oru") return parseOru(htmlText, source, stats);
  if (source.kind === "mau") return parseMau(htmlText, source, stats);
  if (source.kind === "varbi-api") return parseVarbiApi(htmlText, source, stats);
  if (source.kind === "jobtech") return parseJobtech(htmlText, source, stats);
  if (source.kind === "du") return parseDu(htmlText, source, stats);
  return parseVarbi(htmlText, source, stats);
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

// request: optional { method, headers, body } from the source (Dalarna's
// list is a form POST); everything else is a plain GET.
async function fetchWithTimeout(fetchFn, url, request = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetchFn(url, {
      method: request.method || "GET",
      headers: { "user-agent": "PhDPostdocSwedenBoard/0.1 (public vacancy aggregator)", ...(request.headers || {}) },
      ...(request.body ? { body: request.body } : {}),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

// Per-source isolation: one failing (or silently broken) source must not
// abort the whole refresh, and must not prune that source's existing rows.
// A source is "ok" when it fetched successfully AND its list parsed to at
// least one valid listing (title + deadline) of ANY role. Small universities
// often have zero open PhD/postdoc/researcher roles: that is a real "none
// open right now" and still prunes their withdrawn rows. A page with no
// parseable listings at all almost always means the markup changed, so that
// source is skipped and keeps its rows until their deadlines pass.
export async function fetchAllListings(fetchFn = fetch, today = todayStr()) {
  const all = [];
  const perSource = {};
  const errors = [];
  const okSources = [];
  for (const source of SOURCES) {
    try {
      const res = await fetchWithTimeout(fetchFn, source.listUrl, source.request);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const htmlText = await res.text();
      const stats = {};
      const rows = parseSource(htmlText, source, stats).filter((r) => r.deadline >= today);
      if (!stats.listings) throw new Error("no listings parsed at all (markup changed?)");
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

// One DELETE for all pruning: expired rows everywhere, plus rows that a
// successfully fetched source no longer lists (withdrawn postings). Source
// keys are bound parameters (D1 allows 100 per query; SOURCES is far below).
export function buildPruneStatement(okSources, today) {
  if (!okSources.length) return { sql: `DELETE FROM jobs WHERE deadline < ?`, binds: [today] };
  return {
    sql: `DELETE FROM jobs WHERE deadline < ? OR (last_seen < ? AND source IN (${okSources.map(() => "?").join(", ")}))`,
    binds: [today, today, ...okSources],
  };
}

// Worker entry point: called by the daily cron and by POST /api/refresh.
// D1 queries per run = one upsert per source with open rows + one prune.
// The Workers Free plan caps an invocation at 50 D1 queries and 50 fetch
// subrequests, so the free plan tops out around ~45 sources; the Nordic
// expansion needs the Workers Paid plan (1,000 of each).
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
  }
  const prune = buildPruneStatement(okSources, today);
  await env.DB.prepare(prune.sql).bind(...prune.binds).run();
  return { today, upserted, perSource, errors };
}
