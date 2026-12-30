// Wave 5: the staff invitation page hands the code to the app, in 5 languages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../join.html", import.meta.url), "utf8");
const script = html.split("<script>")[1].split("</script>")[0];

function run(hash, ua = "Mozilla/5.0 (Linux; Android 14)", lang = "en") {
  const els = {};
  const el = (id) => (els[id] ||= { id, hidden: id !== "title" && id !== "note" && id !== "lead" ? true : false, textContent: "", href: "", addEventListener() {} });
  for (const id of ["title", "lead", "code-line", "code", "open", "copy", "help", "bad", "note"]) el(id);
  let replaced = "";
  const ctx = {
    navigator: { languages: [lang], language: lang, userAgent: ua },
    location: { hash, search: "", href: "https://watch.hushmile.com/join.html" + hash, replace: (u) => (replaced = u) },
    document: { documentElement: {}, getElementById: el, title: "" },
    window: {},
  };
  vm.runInNewContext(script, ctx);
  return { els, replaced };
}

test("a good link shows the code and opens hushmile://join on Android", () => {
  const { els, replaced } = run("#abcd-efgh-jkmn");
  assert.equal(els.code.textContent, "ABCD-EFGH-JKMN");
  assert.equal(els["code-line"].hidden, false);
  assert.match(replaced, /^intent:\/\/join\?code=ABCD-EFGH-JKMN#Intent;scheme=hushmile;package=app\.hushmile\.journey;end$/);
});

test("iPhone gets no custom-scheme link: the secret is copied into the app", () => {
  const { els, replaced } = run("#ABCDEFGHJKMN", "iPhone");
  assert.ok(!String(els.open.href || "").includes("hushmile://"));
  assert.equal(els.open.hidden, true);
  assert.equal(els.copy.hidden, false);
  assert.equal(els.help.hidden, false);
  assert.equal(replaced, "");
});

test("a broken link says so and opens nothing", () => {
  const { els, replaced } = run("#ABC");
  assert.equal(els.bad.hidden, false);
  assert.equal(els.open.hidden, true);
  assert.equal(replaced, "");
});

test("five languages, no speed, no live tracking", () => {
  for (const lang of ["en", "hi", "te", "ta", "kn"]) {
    const { els } = run("#ABCD-EFGH-JKMN", "iPhone", lang);
    assert.ok(els.title.textContent.length > 5, lang);
    if (lang !== "en") assert.notEqual(els.title.textContent, "Join an office desk in Hushmile", lang);
  }
  assert.doesNotMatch(html, /speed|live tracking/i);
  assert.match(html, /default-src 'none'/);
});
