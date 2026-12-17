// Submit the site's URLs to IndexNow (Bing, Yandex, Naver, Seznam; ChatGPT search and Copilot
// answer from Bing's index, so this is the answer-engine side of SEO).
// Run AFTER a deploy, once https://studysweden.pages.dev/<key>.txt is live:
//   node scripts/indexnow.mjs            (POSTs the urlList)
//   node scripts/indexnow.mjs --dry-run  (prints the urlList, no POST)
// 200/202 = accepted; 400 = bad request; 403 = key file not reachable; 422 = URLs not on the host.
// The key must match INDEXNOW_KEY in src/index.js, which serves /<key>.txt from the Worker.
const HOST = "studysweden.pages.dev";
const KEY = "a6dcb706ea31a0cf2154998af84704d1";
const DRY_RUN = process.argv.includes("--dry-run");

// urlList built from the live sitemap (same URLs the Worker generates from
// D1: home, /universities, /about, /alerts and every /job/<slug>), so it
// tracks daily churn instead of a frozen hand-kept list.
const sitemap = await (await fetch(`https://${HOST}/sitemap.xml`)).text();
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
for (const extra of [`https://${HOST}/llms.txt`, `https://${HOST}/llms-full.txt`]) {
  if (!urlList.includes(extra)) urlList.push(extra);
}
if (DRY_RUN) {
  console.log(`IndexNow dry-run: ${urlList.length} URLs for host ${HOST}`);
  console.log(JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList }, null, 2));
  process.exit(0);
}
const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList }),
});
console.log("IndexNow:", res.status, (await res.text()).slice(0, 200));
process.exit(res.ok ? 0 : 1);
