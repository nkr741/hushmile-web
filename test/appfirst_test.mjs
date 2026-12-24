// App 1.1.5: app-first family links on Android (appfirst.js, j/, index.html).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { APP_PACKAGE, APP_WORDS, appFirst, appPayload, appWords, isAndroid, openAppLink, playLink } from "../appfirst.js";
import { PLAY_URL } from "../family-ux.js";

const here = new URL("..", import.meta.url);
const read = (name) => readFileSync(new URL(name, here), "utf8");
const ANDROID = "Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1";
const DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const DROP = "fedcba9876543210fedcba9876543210";
const PASS = "0123456789abcdef0123456789abcdef";
const HASH = `AB23-CD45.AAAAAAAAAAAAAAAAAAAAAA.d${DROP}.f${PASS}`;

test("only Android gets the install screen; iPhones and computers keep the map", () => {
  assert.equal(isAndroid(ANDROID), true);
  assert.equal(appFirst({ ua: ANDROID, code: "AB23-CD45" }), true);
  assert.equal(appFirst({ ua: IPHONE, code: "AB23-CD45" }), false);
  assert.equal(appFirst({ ua: DESKTOP, code: "AB23-CD45" }), false);
});

test("an SOS keeps the map on Android, and the drop-off code alone stays in the browser", () => {
  assert.equal(appFirst({ ua: ANDROID, code: "AB23-CD45", sos: true }), false);
  assert.equal(appFirst({ ua: ANDROID, code: "" }), false);
  assert.equal(appFirst({ ua: ANDROID, code: null }), false);
});

test("the app gets only a journey it can check", () => {
  assert.equal(appPayload(`#${HASH}`), HASH);
  for (const bad of ["", "#AB23", `d${DROP}`, "AB23-CD45/../x", "AB23-CD45.<x>", "A".repeat(201)]) assert.equal(appPayload(bad), null, bad);
});

test("Open in Hushmile app: the app answers, Google Play without it", () => {
  const link = openAppLink(HASH);
  assert.ok(link.startsWith(`intent://watch?l=${encodeURIComponent(HASH)}#Intent;scheme=hushmile;package=${APP_PACKAGE};`));
  assert.ok(link.endsWith(";end"));
  const fallback = decodeURIComponent(/S\.browser_fallback_url=([^;]+)/.exec(link)[1]);
  assert.equal(fallback, playLink(HASH));
  assert.equal(openAppLink("no"), PLAY_URL);
});

test("installing from the page hands the journey to the app through Google Play", () => {
  const url = new URL(playLink(HASH));
  assert.equal(url.origin, "https://play.google.com");
  assert.equal(url.searchParams.get("id"), APP_PACKAGE);
  assert.equal(url.searchParams.get("referrer"), `hm=${HASH}`);
  assert.equal(playLink(""), PLAY_URL);
});

test("the install screen's words exist in all five languages", () => {
  const keys = Object.keys(APP_WORDS.en).sort().join(",");
  for (const lang of ["en", "te", "hi", "ta", "kn"]) {
    assert.equal(Object.keys(APP_WORDS[lang]).sort().join(","), keys, lang);
    for (const [k, v] of Object.entries(APP_WORDS[lang])) {
      assert.ok(v.trim().length > 3, `${lang} ${k}`);
      assert.ok(!/[{}]/.test(v), `${lang} ${k}`);
      assert.ok(!/\s—\s/.test(v), `${lang} ${k}`);
    }
    if (lang !== "en") assert.notEqual(APP_WORDS[lang].body, APP_WORDS.en.body, lang);
    assert.ok(APP_WORDS[lang].note.includes("Google Play"), lang);
  }
  assert.equal(appWords("xx"), APP_WORDS.en);
});

test("the watch page has the install screen, and an SOS still shows over it", () => {
  const page = read("index.html");
  for (const id of ["app-first", "af-title", "af-body", "af-open", "af-install", "af-note"]) assert.match(page, new RegExp(`id="${id}"`));
  assert.match(page, /body\.af main > :not\(header\):not\(#sos\):not\(#booked-with\):not\(#app-first\)/);
  const app = read("app.js");
  assert.match(app, /paintAppFirst\(!!state\.sos\)/);
  assert.match(app, /from "\.\/appfirst\.js"/);
});

test("j/ hands the link to the watch page and keeps the part after #", () => {
  const page = read("j/index.html");
  assert.match(page, /script-src 'self'/);
  assert.match(page, /src="\.\/go\.js"/);
  assert.equal(read("j/go.js").trim().split("\n").pop(), 'location.replace("../" + location.hash);');
});

test("the privacy page explains the Google Play hand-over in every language", () => {
  const page = read("privacy.html");
  assert.equal((page.match(/data-appfirst/g) || []).length, 5);
  assert.match(page, /install referrer/);
});

// Exercise the complete handoff, not just its payload validator.
test("malformed journeys cannot enter the Android intent or Play referrer", () => {
  for (const candidate of [
    "AB23-CD45?referrer=other",
    "AB23-CD45#Intent;package=other;end",
    "AB23-CD45.AAAA&referrer=other",
    "AB23-CD45.%2F%2Fevil.example",
    `AB23-CD45.${"a".repeat(41)}`,
  ]) {
    assert.equal(appPayload(candidate), null, candidate);
    assert.equal(openAppLink(candidate), PLAY_URL, candidate);
    assert.equal(playLink(candidate), PLAY_URL, candidate);
  }
});

test("a valid journey round-trips through both app and install handoffs", () => {
  const intent = openAppLink(`#${HASH}`);
  const [destination, options] = intent.split("#Intent;");
  assert.equal(new URL(destination).searchParams.get("l"), HASH);
  const fallback = options.split(";").find((part) => part.startsWith("S.browser_fallback_url="));
  assert.ok(fallback);
  const url = new URL(decodeURIComponent(fallback.slice("S.browser_fallback_url=".length)));
  assert.equal(url.origin, "https://play.google.com");
  assert.equal(url.searchParams.get("id"), APP_PACKAGE);
  assert.deepEqual(url.searchParams.getAll("referrer"), [`hm=${HASH}`]);
});
