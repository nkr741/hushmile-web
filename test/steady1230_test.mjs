// 30 Dec 2026: the family page keeps still while a link opens.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { SETTLE_MS, whenSettled } from "../net1214.js";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const page = read("index.html");
const app = read("app.js");

test("whenSettled: once, after the last read, and a failed read does not hold it", async () => {
  let shown = 0;
  let open;
  const slow = new Promise((r) => { open = r; });
  const all = whenSettled([Promise.resolve(), Promise.reject(new Error("offline")), slow], () => { shown += 1; }, 1000, () => {});
  await new Promise((r) => setImmediate(r));
  assert.equal(shown, 0);
  open();
  await all;
  assert.equal(shown, 1);
});

test("whenSettled: a slow read is not waited for past the limit", async () => {
  let shown = 0;
  let open;
  let limit;
  const all = whenSettled([new Promise((r) => { open = r; })], () => { shown += 1; }, undefined, (run, ms) => { limit = ms; run(); });
  assert.equal(limit, SETTLE_MS);
  assert.ok(SETTLE_MS <= 1500);
  assert.equal(shown, 1);
  open();
  await all;
  assert.equal(shown, 1);
});

test("the SOS and the status never wait; the cards and the map do", () => {
  assert.match(page, /body\.settling #status ~ \* \{ visibility: hidden; \}/);
  const at = (id) => page.indexOf(`id="${id}"`);
  for (const id of ["sos", "booked-with", "app-first"]) assert.ok(at(id) > 0 && at(id) < at("status"), id);
  for (const id of ["pass", "night", "stops", "drop", "trip", "help", "map-box"]) assert.ok(at(id) > at("status"), id);
});

test("only the link the page opened with waits, and all three first reads are in", () => {
  assert.equal(app.match(/firstReads\?\.push\(read\)/g).length, 3);
  assert.match(app, /whenSettled\(firstReads, \(\) => document\.body\.classList\.remove\("settling", "fam"\)\);\n\}\nfirstReads = null;/);
});

test("the vehicle photo's place is kept before it loads", () => {
  assert.match(page, /\.trip-photo \{[^}]*width: 100%; aspect-ratio: 4 \/ 3; max-height: 240px; object-fit: cover;/);
});
