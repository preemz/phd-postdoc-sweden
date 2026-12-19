// Copy lint: renders every page with a fake D1 and fails on the AI-writing
// tells the humanizer skill (.claude/skills/humanizer) removes from site copy.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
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
  return { status: res.status, text: visibleText(await res.text()) };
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
