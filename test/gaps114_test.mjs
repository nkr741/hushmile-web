// node --test test/
// Watch page 1.1.4 (API 1.6.9): family pass, browser alerts, night check-in,
// stop times, duty slip signing (#s) and client statement (#c) pages.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { readInput, setLanguage } from "../hushmile-viewer.js";
import { checkHash } from "../passkeys.js";
import * as G from "../gaps114.js";
import { WORDS114, words114 } from "../words114.js";

const require = createRequire(import.meta.url);
const SW = require("../sw.js");
const here = new URL("..", import.meta.url);
const read = (name) => readFileSync(new URL(name, here), "utf8");
const KEY = "0123456789abcdef0123456789abcdef";
const FAM = "fedcba9876543210fedcba9876543210";
const LINK_KEY = "AAECAwQFBgcICQoLDA0ODw";
const NOW = new Date(2026, 11, 10, 21, 0).getTime();

function fakeFetch(answers) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
    const a = typeof answers === "function" ? answers(url, init) : answers;
    return { ok: a.status >= 200 && a.status < 300, status: a.status, json: async () => a.body, blob: async () => a.blob };
  };
  fn.calls = calls;
  return fn;
}

test("the family pass rides after the watch link, in any order with the drop-off key", () => {
  assert.deepEqual(readInput(`https://watch.hushmile.com/#AB23-CD45.f${FAM}`), { code: "AB23-CD45", key: null, family: FAM });
  const all = readInput(`#AB23-CD45.${LINK_KEY}.d${KEY}.f${FAM.toUpperCase()}`);
  assert.equal(all.drop, KEY);
  assert.equal(all.family, FAM);
  assert.equal(all.key.length, 16);
  const swapped = readInput(`#AB23-CD45.f${FAM}.d${KEY}`);
  assert.equal(swapped.drop, KEY);
  assert.equal(swapped.family, FAM);
  // Older forms read exactly as before (no family field).
  assert.deepEqual(readInput(`#AB23-CD45.d${KEY}`), { code: "AB23-CD45", key: null, drop: KEY });
  assert.deepEqual(readInput("AB23-CD45"), { code: "AB23-CD45", key: null });
  // Not 32 hex: ignored, never taken for a link key.
  assert.deepEqual(readInput("#AB23-CD45.f0123"), { code: "AB23-CD45", key: null });
  // An older page reads only what is before the first dot: the code still opens.
  assert.equal(`AB23-CD45.f${FAM}`.split(".")[0], "AB23-CD45");
});

test("#s and #c open the signing and statement pages; check links keep theirs", () => {
  assert.equal(G.pageFor(`#s${KEY}`), `./sign.html#s${KEY}`);
  assert.equal(G.pageFor(`c${KEY.toUpperCase()}`), `./statement.html#c${KEY}`);
  assert.equal(G.pageFor("#AB23-CD45"), "");
  assert.equal(G.pageFor(`#d${KEY}`), "");
  assert.equal(G.pageFor(`#c${LINK_KEY}`), "", "a 22 character c-link is the check page");
  assert.equal(checkHash(`c${LINK_KEY}`), `c${LINK_KEY}`);
  assert.equal(checkHash(`c${KEY}`), "", "the check page does not take a statement key");
  assert.equal(G.pageKey(`#s${KEY}`, "s"), KEY);
  assert.equal(G.pageKey(`#c${KEY}`, "s"), null);
  assert.equal(G.pageKey("#s0123", "s"), null);
});

test("the pass is read with a POST body, never in a URL; states are checked", async () => {
  const f = fakeFetch({ status: 200, body: { state: "active", expiresAt: NOW + 3 * 3600000, endsWithTrip: true, push: true, night: { on: true, dueAt: NOW + 900000 }, stops: [{ n: 1, kind: "pickup", planned: NOW - 600000, state: "boarded", doneAt: NOW - 300000 }, { n: 2, kind: "pickup", etaMin: 7 }, { n: 1, kind: "stop", place: "Example Gate" }, { n: "x", kind: "pickup" }] } });
  const pass = await G.readPass(FAM, f);
  assert.equal(f.calls[0].url, G.PASS_API);
  assert.equal(f.calls[0].init.method, "POST");
  assert.ok(!f.calls[0].url.includes(FAM));
  assert.deepEqual(f.calls[0].body, { key: FAM });
  assert.equal(pass.state, "active");
  assert.equal(pass.push, true);
  assert.equal(pass.stops.length, 3, "a malformed stop is dropped");
  assert.equal(pass.night.dueAt, NOW + 900000);
  assert.deepEqual(await G.readPass(FAM, fakeFetch({ status: 404, body: { error: "not_found" } })), { state: "unknown" });
  assert.equal(await G.readPass(FAM, fakeFetch({ status: 500, body: null })), null);
  assert.equal(await G.readPass(FAM, fakeFetch({ status: 200, body: { state: "weird" } })), null);
  const none = fakeFetch({ status: 200, body: {} });
  assert.equal(await G.readPass("nope", none), null);
  assert.equal(none.calls.length, 0, "a bad key never reaches the network");
});

test("the link says until when it works, or that it stopped", () => {
  setLanguage("en");
  assert.match(G.passLine({ state: "active", expiresAt: NOW + 2 * 3600000 }, NOW), /^This link works until 10\u00A0Dec\u00A02026, 11:00\u00A0pm$/i);
  assert.equal(G.passLine({ state: "off" }, NOW), "This link was turned off by the travel office.");
  assert.equal(G.passLine({ state: "expired" }, NOW), "This link has ended.");
  assert.equal(G.passLine({ state: "active", expiresAt: NOW - 1 }, NOW), "This link has ended.");
  setLanguage("te");
  assert.match(G.passLine({ state: "active", expiresAt: NOW + 3600000 }, NOW), /ఈ లింక్ .* వరకు పనిచేస్తుంది/);
  setLanguage("en");
});

test("night check-in: waiting, missed, done; one tap sends the key in a POST body", async () => {
  setLanguage("en");
  assert.equal(G.nightView(null), null);
  assert.equal(G.readNight({ on: false }), null);
  const waiting = G.nightView(G.readNight({ on: true, dueAt: NOW }));
  assert.equal(waiting.button, true);
  assert.match(waiting.line, /^Please check in by/);
  assert.equal(G.nightView({ missedAt: NOW, dueAt: NOW }).line, "No check-in yet. The travel office has been told.");
  const done = G.nightView({ checkinAt: NOW, dueAt: NOW });
  assert.equal(done.button, false);
  assert.match(done.line, /^Reached safely, 9:00 pm/);
  assert.equal(G.nightView({ dueAt: null }).button, false);
  const f = fakeFetch({ status: 200, body: { night: { on: true, checkinAt: NOW } } });
  assert.deepEqual(await G.sendCheckin(FAM, f), { dueAt: null, checkinAt: NOW, missedAt: null });
  assert.equal(f.calls[0].url, G.CHECKIN_API);
  assert.deepEqual(f.calls[0].body, { key: FAM });
  assert.equal(await G.sendCheckin(FAM, fakeFetch({ status: 410, body: { error: "link_off" } })), null);
});

test("stop times: boarded, minutes away, planned, not boarded", () => {
  setLanguage("en");
  const lines = G.stopLines(G.readStops([
    { n: 1, kind: "pickup", state: "boarded", doneAt: NOW },
    { n: 2, kind: "pickup", etaMin: 7 },
    { n: 3, kind: "pickup", planned: NOW },
    { n: 4, kind: "pickup", state: "no_show" },
    { n: 1, kind: "stop", place: "Example Gate", state: "reached", doneAt: NOW },
  ]));
  assert.deepEqual(lines.map((l) => [l.name, l.when, l.done]), [
    ["Pickup 1", "Boarded 9:00 pm", true],
    ["Pickup 2", "About 7 min away", false],
    ["Pickup 3", "Planned 9:00 pm", false],
    ["Pickup 4", "Not boarded", false],
    ["Example Gate", "Reached 9:00 pm", true],
  ]);
});

test("browser alerts: offered only where the browser can; ask once; the subscription goes with the key", async () => {
  assert.equal(G.pushSupport({ navigator: { serviceWorker: {} }, PushManager: function () {}, Notification: function () {} }), "ok");
  assert.equal(G.pushSupport({ navigator: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)" } }), "ios");
  assert.equal(G.pushSupport({ navigator: { userAgent: "Old" } }), "no");
  const pub = G.bytesToB64u(new Uint8Array(65).fill(4));
  let subscribed = null;
  const sub = { toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => { sub.gone = true; return true; } };
  const reg = { pushManager: { getSubscription: async () => subscribed, subscribe: async (opts) => { assert.equal(opts.userVisibleOnly, true); assert.equal(opts.applicationServerKey.length, 65); subscribed = sub; return sub; } } };
  const f = fakeFetch((url) => (url === G.PUSH_KEY_API ? { status: 200, body: { key: pub } } : { status: 200, body: { on: true } }));
  assert.equal(await G.alertsOn(FAM, { reg, fetchFn: f, askPermission: async () => "granted", lang: "ta" }), "on");
  const on = f.calls.find((c) => c.url === G.PUSH_ON_API);
  assert.deepEqual(on.body, { key: FAM, sub: { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "p", auth: "a" } }, lang: "ta" });
  assert.equal(await G.alertsOn(FAM, { reg, fetchFn: f, askPermission: async () => "denied" }), "blocked");
  assert.equal(await G.alertsOn(FAM, { reg, fetchFn: fakeFetch({ status: 503, body: { error: "not_available" } }), askPermission: async () => "granted" }), "fail");
  const off = fakeFetch({ status: 200, body: {} });
  assert.equal(await G.alertsOff(FAM, { reg, fetchFn: off }), true);
  assert.deepEqual(off.calls[0].body, { key: FAM, endpoint: "https://fcm.googleapis.com/fcm/send/x" });
  assert.equal(sub.gone, true);
});

test("the service worker words every alert kind in five languages; unknown kinds show nothing", () => {
  const kinds = ["started", "delay", "driver_changed", "stop", "boarded", "arrived", "ended", "cancelled", "sos", "sos_resolved", "checkin_missed", "link_off"];
  const scripts = { hi: /[\u0900-\u097F]/, te: /[\u0C00-\u0C7F]/, ta: /[\u0B80-\u0BFF]/, kn: /[\u0C80-\u0CFF]/ };
  for (const lang of ["en", "hi", "te", "ta", "kn"]) {
    for (const kind of kinds) {
      const note = SW.pushNote({ v: 1, kind, at: NOW, lang, tag: "hm-abcdef01" });
      assert.ok(note && note.options.body.length > 10, `${lang} ${kind}`);
      if (scripts[lang]) assert.match(note.options.body, scripts[lang], `${lang} ${kind}`);
      assert.equal(note.options.tag, "hm-abcdef01");
    }
    assert.deepEqual(Object.keys(SW.PUSH_WORDS[lang]).sort(), Object.keys(SW.PUSH_WORDS.en).sort(), lang);
  }
  assert.equal(SW.pushNote({ kind: "nope", lang: "en" }), null);
  assert.equal(SW.pushNote({ kind: "title", lang: "en" }), null);
  assert.equal(SW.pushNote(null), null);
  assert.equal(SW.pushNote({ kind: "sos", lang: "xx" }).options.requireInteraction, true, "unknown language: English, SOS stays on screen");
  assert.equal(SW.pushNote({ kind: "arrived", lang: "en" }).options.requireInteraction, false);
});

test("duty slip: strokes to the 0..1000 box, at least a name and 8 points, errors in words", async () => {
  const packed = G.packStrokes([[[0, 0], [150, 110], [300, 220]], [[10, 10]], []], 300, 220);
  assert.deepEqual(packed, [[0, 0, 500, 500, 1000, 1000], [33, 45]]);
  assert.equal(G.strokePoints(packed), 4);
  assert.equal(G.readyToSign("Ravi", packed), false);
  const more = G.packStrokes([Array.from({ length: 10 }, (_, i) => [i * 10, i * 5])], 100, 100);
  assert.equal(G.readyToSign("R", more), false);
  assert.equal(G.readyToSign(" Ravi ", more), true);
  const ok = fakeFetch({ status: 200, body: { state: "signed", signer: "Ravi", signedAt: NOW, slip: {} } });
  const got = await G.signSlip(KEY, " Ravi ", more, ok);
  assert.equal(got.state, "signed");
  assert.deepEqual(ok.calls[0].body, { key: KEY, name: "Ravi", strokes: more });
  assert.equal(ok.calls[0].url, G.SLIP_SIGN_API);
  for (const [status, error] of [[410, "expired"], [409, "signed"], [400, "need_more"], [404, "not_found"], [500, "fail"]]) {
    assert.equal((await G.signSlip(KEY, "Ravi", more, fakeFetch({ status, body: { error: "x" } }))).error, error);
  }
  assert.deepEqual(await G.readSlip("bad"), { error: "not_found" });
  assert.equal((await G.readSlip(KEY, fakeFetch({ status: 200, body: { state: "open", slip: { day: "2026-12-01" } } }))).state, "open");
  setLanguage("en");
  const rows = G.slipRows({ day: "2026-12-01", from: "A", to: "B", vehicle: "TS00 XX 0000", driver: "", km: 42.34, hours: 3, charges: [{ kind: "toll", amount: 120 }, { kind: "other", amount: 5 }] });
  assert.deepEqual(rows, [["Date", "1\u00A0Dec\u00A02026"], ["Route", "A → B"], ["Vehicle", "TS00 XX 0000"], ["Distance (km)", "42.3"], ["Hours", "3"], ["Toll", "₹120"]]);
});

test("client statement: read with the key in a POST body; off, ended and unknown links say so", async () => {
  const f = fakeFetch({ status: 200, body: { agency: "Example Travels", from: "2026-11-01", to: "2026-11-30", closing: 1200, rows: [], invoices: [] } });
  assert.equal((await G.readStatement(KEY, f)).agency, "Example Travels");
  assert.deepEqual(f.calls[0].body, { key: KEY });
  assert.ok(!f.calls[0].url.includes(KEY));
  assert.equal((await G.readStatement(KEY, fakeFetch({ status: 410, body: { error: "off" } }))).error, "off");
  assert.equal((await G.readStatement(KEY, fakeFetch({ status: 410, body: { error: "expired" } }))).error, "expired");
  assert.equal((await G.readStatement(KEY, fakeFetch({ status: 404, body: {} }))).error, "not_found");
  assert.equal((await G.readStatement("x")).error, "not_found");
  assert.equal(G.rupees(1234567.5), "₹12,34,567.50");
});

test("the 1.1.4 words exist in every language with the same holes, in each language's script", () => {
  const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  const scripts = { hi: /[\u0900-\u097F]/, te: /[\u0C00-\u0C7F]/, ta: /[\u0B80-\u0BFF]/, kn: /[\u0C80-\u0CFF]/ };
  for (const lang of ["hi", "te", "ta", "kn"]) {
    for (const [key, en] of Object.entries(WORDS114.en)) {
      const text = WORDS114[lang][key];
      assert.ok(text, `${lang} ${key}`);
      assert.equal(holes(text), holes(en), `${lang} ${key}`);
      if (key !== "stPdf") assert.match(text, scripts[lang], `${lang} ${key}`);
    }
    assert.equal(Object.keys(WORDS114[lang]).length, Object.keys(WORDS114.en).length, lang);
  }
  assert.equal(words114("xx", "stopEta", { n: 3 }), "About 3 min away");
  for (const lang of Object.keys(WORDS114)) {
    for (const text of Object.values(WORDS114[lang])) assert.doesNotMatch(text, /\blive\b|real-time/i);
  }
});

test("pages: no camera, no inline script, strict CSP; the watch page has the new boxes", () => {
  for (const name of ["sign.html", "statement.html"]) {
    const page = read(name);
    assert.match(page, /Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self';/, name);
    assert.doesNotMatch(page, /<script>(?!<)/, name);
    assert.doesNotMatch(page, /style="/, `${name}: no inline style under this CSP`);
    assert.match(page, /noindex/, name);
  }
  for (const name of ["sign.js", "statement.js", "gaps114.js", "sw.js", "app.js"]) {
    const src = read(name);
    assert.doesNotMatch(src, /getUserMedia|capture=|mediaDevices/, `${name}: no camera`);
    assert.doesNotMatch(src, /\breal-time\b/i, name);
  }
  const index = read("index.html");
  for (const id of ["pass", "pass-line", "alerts", "alerts-btn", "night", "night-btn", "stops", "stops-list"]) assert.match(index, new RegExp(`id="${id}"`), id);
  assert.match(index, /worker-src 'self'/);
  const app = read("app.js");
  assert.match(app, /\(family \? `\.f\$\{family\}` : ""\)/, "the family pass stays in the address");
  assert.match(app, /pageFor\(input\)/);
  assert.match(read("sign.js"), /packStrokes/);
});

test("privacy: family links, browser alerts, night check-in, sharing check, signatures, statements and imports", () => {
  const page = read("privacy.html");
  for (const id of ["family-link", "browser-alerts", "night-checkin", "pickup-attendance", "sharing-check", "duty-slips", "client-billing", "list-import"]) assert.match(page, new RegExp(`id="${id}"`), id);
  assert.match(page, /<span id="app-version">1\.1\.4, build 142<\/span>/);
  assert.match(page, /No photo is taken and no camera is used/);
  assert.match(page, /service worker only when a family turns on browser alerts/);
  assert.match(page, /Families never sign in/);
  assert.doesNotMatch(page, /\breal-time\b/i);
  for (const lang of ["ta", "kn", "te", "hi"]) {
    const start = page.indexOf(`<details lang="${lang}">`);
    assert.ok(page.slice(start, page.indexOf("</details>", start)).includes("data-gaps114"), lang);
  }
});

// Naveen's review of build 142: one date style, as in the app.
test("dates read 11 Jan 2027 and times 12-hour, in every language", () => {
  for (const l of ["en", "hi", "te", "ta", "kn"]) {
    setLanguage(l);
    const d = G.dayText("2027-01-11");
    assert.match(d, /^11\u00A0\S+\u00A02027$/, l);
    assert.ok(!d.includes("2027-01"), l);
    const at = G.whenText(new Date(2027, 0, 11, 12, 30).getTime());
    // te/ta/kn: the day-period word before the time (review of the story screens).
    assert.match(at, ["te", "ta", "kn"].includes(l) ? /^11\u00A0\S+\u00A02027, \S+[\s\u00A0]12:30$/ : /^11\u00A0\S+\u00A02027, 12:30\u00A0pm$/, l);
  }
  setLanguage("en");
  assert.equal(G.dayText("2027-01-11"), "11\u00A0Jan\u00A02027");
  assert.equal(G.dayText(""), "");
  assert.equal(G.dayText("soon"), "soon");
  const st = readFileSync(new URL("statement.js", here), "utf8");
  assert.ok(!/\$\{v\.day \|\| ""\}|\$\{r\.day \|\| ""\}|day: v\.dueDay \}/.test(st), "statement shows raw ISO days");
});

test("signatures are dark ink on white, whatever the theme", () => {
  const css = readFileSync(new URL("page114.css", here), "utf8");
  assert.match(css, /\.pad \{[^}]*background: #fff;/);
  const dark = css.match(/@media \(prefers-color-scheme: dark\)[^\n]*/g) || [];
  for (const block of dark) assert.ok(!block.includes(".pad"), "dark theme must not repaint the pad");
  const js = readFileSync(new URL("sign.js", here), "utf8");
  const inks = [...js.matchAll(/strokeStyle = "(#[0-9a-f]{6})"/gi)].map((m) => m[1]);
  assert.ok(inks.length >= 2);
  for (const ink of inks) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16));
    assert.ok(r + g + b < 200, `ink ${ink} is dark`);
  }
});
