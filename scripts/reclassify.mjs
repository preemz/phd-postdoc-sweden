// Recompute the field and position type of every stored row with the current
// rules in src/ingest.js. The daily ingest rewrites both for positions it sees
// again, so this is only needed to show a rule change before the next run.
//   node scripts/reclassify.mjs --local              (wrangler dev database)
//   node scripts/reclassify.mjs --remote             (production D1)
//   node scripts/reclassify.mjs --remote --dry-run   (print changes only)
// --remote needs CLOUDFLARE_API_TOKEN, the same as `wrangler deploy`.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { classifyField, classifyType } from "../src/ingest.js";

const target = process.argv.includes("--remote") ? "--remote" : process.argv.includes("--local") ? "--local" : null;
if (!target) {
  console.error("Pass --local or --remote.");
  process.exit(1);
}
const DRY_RUN = process.argv.includes("--dry-run");

function d1(args) {
  return execFileSync("./node_modules/.bin/wrangler", ["d1", "execute", "phd-postdoc-sweden", target, "--yes", ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });
}

const sqlText = (s) => `'${String(s).replace(/'/g, "''")}'`;

const [{ results: rows }] = JSON.parse(d1(["--json", "--command", "SELECT id, title, department, type, field FROM jobs"]));
const updates = [];
const moves = new Map();
for (const row of rows) {
  const field = classifyField(row.title, row.department || "");
  // classifyType returns null for titles the ingest would now skip; leave
  // those rows' type alone rather than guess.
  const type = classifyType(row.title) || row.type;
  if (field === row.field && type === row.type) continue;
  updates.push(`UPDATE jobs SET field = ${sqlText(field)}, type = ${sqlText(type)} WHERE id = ${Number(row.id)};`);
  const key = `${row.type}/${row.field} -> ${type}/${field}`;
  moves.set(key, (moves.get(key) || 0) + 1);
}

console.log(`${rows.length} rows, ${updates.length} to change.`);
for (const [key, n] of [...moves].sort((a, b) => b[1] - a[1])) console.log(`  ${n}\t${key}`);
if (!updates.length || DRY_RUN) process.exit(0);

const file = join(mkdtempSync(join(tmpdir(), "reclassify-")), "updates.sql");
writeFileSync(file, `${updates.join("\n")}\n`);
d1(["--file", file]);
console.log(`Applied ${updates.length} updates (${target}).`);
