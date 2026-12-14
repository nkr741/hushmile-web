// watch.hushmile.com/.well-known/assetlinks.json lets Android open /j/ family
// links straight in the Hushmile app (App Links). The fingerprints come from
// Play Console > App integrity: the app signing key and the upload key.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const at = new URL("../.well-known/assetlinks.json", import.meta.url);
const ui = new URL("../.nojekyll", import.meta.url);

test("assetlinks.json names the Hushmile app and its Play keys", () => {
  const list = JSON.parse(readFileSync(at, "utf8"));
  assert.equal(Array.isArray(list), true);
  assert.equal(list.length, 1);
  const [entry] = list;
  assert.deepEqual(entry.relation, ["delegate_permission/common.handle_all_urls"]);
  assert.equal(entry.target.namespace, "android_app");
  assert.equal(entry.target.package_name, "app.hushmile.journey");
  const keys = entry.target.sha256_cert_fingerprints;
  assert.equal(keys.length >= 2, true);
  assert.equal(new Set(keys).size, keys.length, "no fingerprint twice");
  for (const k of keys) assert.match(k, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/, k);
});

test("GitHub Pages serves the .well-known folder", () => {
  assert.equal(existsSync(ui), true, ".nojekyll keeps dot folders published");
});

test("the /j/ page exists so shared /j/ links never hit the not-found page", () => {
  assert.equal(existsSync(new URL("../j/index.html", import.meta.url)), true);
  assert.equal(existsSync(new URL("../j/go.js", import.meta.url)), true);
});
