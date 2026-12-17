// One-shot ingest from Node: fetch the official vacancy lists, build the same
// per-source upsert SQL the Worker cron uses, and apply it with wrangler.
//
//   node scripts/ingest.mjs --remote   (default)
//   node scripts/ingest.mjs --local    (wrangler dev database)
import { execFileSync } from "node:child_process";
import { writeFileSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES, fetchAllListings, buildUpsertSql, todayStr } from "../src/ingest.js";

// Node 26 can throw ERR_INVALID_STATE from GC after a successful execFileSync;
// it must not mask a successful ingest. Verify by row count afterwards instead.
process.on("uncaughtException", (e) => {
  if (e?.code === "ERR_INVALID_STATE" || /FileHandle/.test(e.message)) return;
  throw e;
});

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv.includes("--local") ? "--local" : "--remote";
const sqlPath = join(root, ".ingest.sql");

const today = todayStr();
const { rows, perSource, errors, okSources } = await fetchAllListings(fetch, today);
console.log(JSON.stringify({ today, mode, perSource, total: rows.length, errors }));

const statements = [];
for (const source of SOURCES) {
  if (!okSources.includes(source.key)) continue;
  const sql = buildUpsertSql(rows, today, source.key);
  if (sql) statements.push(`${sql};`);
  // Withdrawn-posting prune for this successfully fetched source. Source keys
  // are code constants from SOURCES, never user input, so inlining is safe.
  statements.push(`DELETE FROM jobs WHERE source = '${source.key}' AND last_seen < '${today}';`);
}
statements.push(`DELETE FROM jobs WHERE deadline < '${today}';`);
writeFileSync(sqlPath, statements.join("\n"));

const localWrangler = join(root, "node_modules", ".bin", "wrangler");
const wranglerBin = existsSync(localWrangler) ? localWrangler : "wrangler";
const env = { ...process.env };
delete env.CLOUDFLARE_API_TOKEN; // launchd token is invalid for D1; OAuth login works.

try {
  const out = execFileSync(
    wranglerBin,
    ["d1", "execute", "phd-postdoc-sweden", mode, "--file", sqlPath],
    { env, cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
  );
  console.log(out.slice(-2000));
} finally {
  rmSync(sqlPath, { force: true });
}

const countOut = execFileSync(
  wranglerBin,
  ["d1", "execute", "phd-postdoc-sweden", mode, "--json", "--command", "SELECT COUNT(*) AS n FROM jobs"],
  { env, cwd: root, encoding: "utf8" }
);
console.log("jobs in db:", countOut.trim().slice(-500));
