// App 1.1.3+141 QA: family circle invites open on our own domain
// (watch.hushmile.com/circle.html) instead of hushmile.app, which Hushmile
// does not own. The invite carries the circle key, so the page must never
// send it anywhere; it only hands it to the app on this phone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../circle.html", import.meta.url), "utf8");
const script = html.split("<script>")[1].split("</script>")[0];
const ID = "0123456789abcdef0123456789abcdef";
const KEY = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8";
const INVITE = `HMC1.${ID}.${KEY}`;

function run(hash, ua = "Mozilla/5.0 (Linux; Android 14)", lang = "en") {
  const els = {};
  const el = (id) => (els[id] ||= { id, hidden: !["title", "note", "lead"].includes(id), textContent: "", href: "", addEventListener() {} });
  for (const id of ["title", "lead", "open", "copy", "help", "bad", "note"]) el(id);
  let replaced = "";
  const ctx = {
    navigator: { languages: [lang], language: lang, userAgent: ua },
    location: { hash, search: "", href: "https://watch.hushmile.com/circle.html" + hash, replace: (u) => (replaced = u) },
    document: { documentElement: {}, getElementById: el, title: "" },
    window: {},
  };
  vm.runInNewContext(script, ctx);
  return { els, replaced, ctx };
}

test("a good invite opens hushmile://circle on Android with the invite", () => {
  const { els, replaced } = run("#" + INVITE);
  assert.equal(replaced, `intent://circle?c=${INVITE}#Intent;scheme=hushmile;package=app.hushmile.journey;end`);
  assert.equal(els.open.hidden, false);
  assert.equal(els.copy.hidden, false);
  assert.equal(els.bad.hidden, true);
});

test("iPhone gets no custom-scheme link: the secret is copied into the app", () => {
  const { els, replaced } = run("#" + INVITE, "iPhone");
  assert.ok(!String(els.open.href || "").includes("hushmile://"));
  assert.equal(els.open.hidden, true);
  assert.equal(els.copy.hidden, false);
  assert.equal(els.help.hidden, false);
  assert.equal(replaced, "");
});

test("a broken or foreign invite says so and opens nothing", () => {
  for (const h of ["", "#HMC1.abc", "#AB23-CD45", `#HMC1.${ID}.short`]) {
    const { els, replaced } = run(h);
    assert.equal(els.bad.hidden, false, h);
    assert.equal(els.open.hidden, true, h);
    assert.equal(replaced, "", h);
  }
});

test("the page makes no network request: CSP has no connect, img or frame source, no fetch in the script", () => {
  const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(csp, /default-src 'none'/);
  assert.doesNotMatch(csp, /connect-src|img-src|frame-src|https?:/);
  assert.doesNotMatch(script, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|new Image/);
  assert.match(html, /name="referrer" content="no-referrer"/);
});

for (const lang of ["en", "hi", "te", "ta", "kn"]) {
  test(`[${lang}] every line is translated, no Live wording, no sign-in`, () => {
    const { els } = run("#" + INVITE, "Mozilla/5.0 (Linux; Android 14)", lang);
    for (const id of ["title", "lead", "open", "copy", "help", "note"]) {
      assert.ok(els[id].textContent.length > 3, `${lang} ${id}`);
      if (lang !== "en") assert.notEqual(els[id].textContent, run("#" + INVITE).els[id].textContent, `${lang} ${id} translated`);
      assert.doesNotMatch(els[id].textContent, /\blive\b|real[- ]?time|sign in|log ?in|password/i, `${lang} ${id}`);
    }
  });
}
