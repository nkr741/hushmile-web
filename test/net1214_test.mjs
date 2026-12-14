// Audit 14 Dec 2026: every request has a deadline, so a weak signal ends in
// the page's "check your internet" line and its retry, never an endless
// "Loading…" or "Saving…".
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { withDeadline, REQUEST_MS, FILE_MS } from "../net1214.js";
import { post as cabPost } from "../cab.js";
import { post as checkPost } from "../check.js";
import { post as livePost } from "../company-live.js";
import { post as disputesPost } from "../company-disputes.js";
import { post as moneyPost, file as moneyFile } from "../company-money.js";
import { tourPost } from "../tour.js";
import { readReplay } from "../replay1214.js";
import { readDrop } from "../hushmile-viewer.js";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("withDeadline adds an abort signal and keeps the caller's own", () => {
  const got = withDeadline({ method: "POST" });
  assert.equal(got.method, "POST");
  assert.ok(got.signal instanceof AbortSignal);
  const own = new AbortController().signal;
  assert.equal(withDeadline({ signal: own }).signal, own);
  assert.ok(withDeadline().signal instanceof AbortSignal);
  assert.ok(REQUEST_MS >= 15000 && REQUEST_MS <= 30000);
  assert.ok(FILE_MS > REQUEST_MS);
});

test("a request that never answers ends as offline instead of hanging", async () => {
  const hang = (url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));
  const keep = setTimeout(() => {}, 1000); // AbortSignal.timeout does not keep node awake
  const res = await hang("x", withDeadline({}, 20)).then(() => "answered", () => "aborted");
  clearTimeout(keep);
  assert.equal(res, "aborted");
});

test("every page's request helper sends a deadline", async () => {
  const seen = [];
  const stub = async (url, init) => { seen.push(init && init.signal instanceof AbortSignal); return { ok: false, status: 503, json: async () => ({}), blob: async () => null }; };
  await cabPost("/cab/more", {}, stub);
  await checkPost("/slip/verify", {}, stub);
  await livePost("/client/company/live", {}, stub);
  await disputesPost("/client/company/disputes", {}, stub);
  await moneyPost("/client/company/bill", {}, stub);
  await moneyFile("/client/company/bill/pdf", {}, stub);
  await tourPost("read", {}, stub);
  await readReplay("a".repeat(32), "en", stub);
  await readDrop("a".repeat(32), stub);
  assert.equal(seen.length, 9);
  assert.ok(seen.every(Boolean), JSON.stringify(seen));
});

test("no page script calls fetch without a deadline", () => {
  for (const f of readdirSync(new URL("..", import.meta.url)).filter((n) => n.endsWith(".js") && n !== "sw.js" && n !== "net1214.js")) {
    const src = read(f);
    for (const m of src.matchAll(/\b(?:fetchFn|fetcher|fetch)\((?!\s*\))[^;\n]*/g)) {
      if (/^fetch\(\s*\)|typeof fetch/.test(m[0])) continue;
      assert.match(m[0], /withDeadline\(/, `${f}: ${m[0].slice(0, 90)}`);
    }
  }
});

test("audit: a second tap while a request is on its way does nothing", async () => {
  const { busyWhile } = await import("../net1214.js");
  const button = { disabled: false };
  let runs = 0, release;
  const first = busyWhile(button, () => { runs++; return new Promise((r) => { release = r; }); });
  assert.equal(button.disabled, true);
  assert.equal(await busyWhile(button, async () => { runs++; }), undefined);
  release("done");
  assert.equal(await first, "done");
  assert.equal(runs, 1);
  assert.equal(button.disabled, false, "the button comes back after the answer");
  await assert.rejects(busyWhile(button, async () => { throw new Error("x"); }));
  assert.equal(button.disabled, false, "and after a failure");
});

test("audit: the cab request and the question on a charge send once per tap", () => {
  assert.match(read("company-money.js"), /busyWhile\(e\.submitter[^\n]*\n[^\n]*\n[^\n]*\n[^\n]*\n\s*const res = await post\("\/client\/company\/request"/);
  assert.match(read("company-disputes.js"), /busyWhile\(e\.submitter[^\n]*\n[^\n]*\n[^\n]*\n\s*const res = await post\("\/client\/company\/dispute"/);
});

test("audit: a page that could not load offline tries again by itself, only while its message is still shown", async () => {
  const { retryWhenOffline, OFFLINE_RETRY_MS } = await import("../net1214.js");
  const timers = [];
  const later = (fn, ms) => timers.push({ fn, ms });
  let runs = 0;
  const node = { isConnected: true };
  assert.equal(retryWhenOffline(503, node, () => runs++, later), false, "a server answer is not retried");
  assert.equal(retryWhenOffline(410, node, () => runs++, later), false);
  assert.equal(retryWhenOffline(0, node, () => runs++, later), true);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, OFFLINE_RETRY_MS);
  timers[0].fn();
  assert.equal(runs, 1);
  const gone = { isConnected: false };
  retryWhenOffline(0, gone, () => runs++, later);
  timers[1].fn();
  assert.equal(runs, 1, "a newer screen cancels the retry");
});

test("audit: the cab page, the company money page and the questions page retry after an offline load", () => {
  assert.match(read("cab.js"), /retryWhenOffline\(res\.status, out\.firstChild, \(\) => alertPage\(r, true\)\)/);
  assert.match(read("cab.js"), /retryWhenOffline\(res\.status, out\.firstChild, \(\) => confirmPage\(r\)\)/);
  for (const fn of ["pos(r)", "bill(r)", "carbon(r)", "requests(r, box)"]) assert.ok(read("company-money.js").includes(`retryWhenOffline(res.status, box.firstChild, () => ${fn})`), fn);
  assert.match(read("company-disputes.js"), /retryWhenOffline\(res\.status, box\.firstChild, \(\) => load\(r\)\)/);
});
