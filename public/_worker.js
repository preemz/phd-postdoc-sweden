// Pages front door for studysweden.pages.dev (Advanced Mode: _worker.js
// handles every request; the tiny index.html asset is never served).
// The app itself (SSR pages, D1, daily cron ingest, refresh endpoint) runs in
// the phd-postdoc-sweden Worker — Pages cannot run cron triggers. This proxy
// forwards every request to that Worker and tells it the public host via
// x-forwarded-host, which the Worker uses for alert-form redirects
// (canonical URLs always point at studysweden.pages.dev regardless).
const UPSTREAM = "https://phd-postdoc-sweden.developer-hirai.workers.dev";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const target = `${UPSTREAM}${url.pathname}${url.search}`;
    const headers = new Headers(request.headers);
    headers.set("x-forwarded-host", url.host);
    headers.set("x-forwarded-proto", "https");
    headers.delete("host");
    const init = { method: request.method, headers, redirect: "manual" };
    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = request.body;
    }
    return fetch(target, init);
  },
};
