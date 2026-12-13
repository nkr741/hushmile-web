// node --test test/
// App 1.1.4 story items on the watch page: one link for the whole tour (who
// drives now), honest silence, and "Book this travels again".
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { setLanguage } from "../hushmile-viewer.js";
import * as G from "../gaps114.js";
import { WORDS114 } from "../words114.js";

const require = createRequire(import.meta.url);
const SW = require("../sw.js");
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const KEY = "0123456789abcdef0123456789abcdef";
const NOW = new Date(2026, 11, 10, 21, 0).getTime();
const fetchOf = (status, body) => { const calls = []; const fn = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: status < 300, status, json: async () => body }; }; fn.calls = calls; return fn; };

test("the pass carries who drives now, the last update and book again", async () => {
  setLanguage("en");
  const f = fetchOf(200, { state: "active", expiresAt: NOW + 3600000, push: false, cab: { driver: "Suresh", vehicle: "TS09 CD 5678", since: NOW - 600000, changed: true }, lastAt: NOW - 180000, silenceMin: 25, now: NOW });
  const p = await G.readPass(KEY, f);
  assert.equal(p.cab.driver, "Suresh");
  assert.equal(p.cab.vehicle, "TS09 CD 5678");
  const lines = G.cabLines(p);
  assert.equal(lines.now, "Now driving: Suresh · TS09 CD 5678");
  assert.match(lines.changed, /^Driver or vehicle changed .*(am|pm)\. Same link, same trip\.$/);
  const q = G.quietView(p, NOW, NOW);
  assert.deepEqual([q.quiet, q.title], [false, "Last update 3 min ago"]);
  // 4 minutes on this browser's clock (the server's clock counts).
  assert.equal(G.quietView(p, NOW + 240000, NOW).title, "Last update 7 min ago");
  assert.equal(p.bookAgain, null);
});

test("honest silence: 'No update for 25 min', in amber, never 'live'", async () => {
  setLanguage("en");
  const p = G.readStory({ cab: { driver: "Ravi", vehicle: "TS09 AB 1234" }, lastAt: NOW - 25 * 60000, silenceMin: 25, now: NOW });
  const q = G.quietView(p, NOW, NOW);
  assert.deepEqual([q.quiet, q.title], [true, "No update for 25 min"]);
  assert.match(q.body, /travel office has been told/);
  // The agency's own silence time.
  assert.equal(G.quietView({ ...p, silenceMin: 40 }, NOW, NOW).quiet, false);
  for (const lang of Object.keys(WORDS114)) {
    for (const k of ["noUpdate", "noUpdateBody", "lastHeard", "cabNow", "cabChanged", "againBtn"]) {
      assert.ok(WORDS114[lang][k], `${lang}.${k}`);
      assert.doesNotMatch(WORDS114[lang][k], /\blive\b|real-time|लाइव|లైవ్|நேரலை|ಲೈವ್/i, `${lang}.${k}`);
    }
    for (const k of ["vehicle_changed", "silence", "resumed"]) assert.ok(SW.PUSH_WORDS[lang][k], `sw ${lang}.${k}`);
  }
  const html = read("index.html");
  assert.match(html, /\.quiet strong \{ color: #965800;/);
  assert.match(html, /id="quiet"[^>]*role="status"/);
});

test("book again: shown after the arrival, checked, honeypot sent as typed", async () => {
  setLanguage("en");
  const p = G.readStory({ bookAgain: { agency: "RR Tours and Travels", phone: "9876543210" } });
  assert.deepEqual(p.bookAgain, { agency: "RR Tours and Travels", phone: "9876543210" });
  // Review of the story screens: the button names the agency, in every language.
  assert.equal(G.w("againBtn", { agency: "RR Travels" }), "Book with RR Travels again");
  for (const lang of Object.keys(WORDS114)) assert.match(WORDS114[lang].againBtn, /\{agency\}/, lang);
  assert.doesNotMatch(read("app.js"), /w114\("againBtn"\)/);
  const good = { name: "Lakshmi", phone: "98480 12345", from: "Hyderabad", to: "Tirupati", date: "2027-01-11", pax: 4, website: "" };
  assert.equal(G.enquiryProblem(good, "2026-12-10"), null);
  for (const bad of [{ name: "L" }, { phone: "12" }, { date: "2026-12-09" }, { pax: 0 }, { to: "" }]) {
    assert.ok(G.enquiryProblem({ ...good, ...bad }, "2026-12-10"), JSON.stringify(bad));
  }
  const f = fetchOf(200, { sent: true, agency: "RR Tours and Travels" });
  assert.equal(await G.sendEnquiry(KEY, good, f), "sent");
  assert.equal(f.calls[0].url, "https://api.hushmile.com/v1/family/enquiry");
  assert.deepEqual(f.calls[0].body, { key: KEY, name: "Lakshmi", phone: "9848012345", from: "Hyderabad", to: "Tirupati", date: "2027-01-11", pax: 4, website: "" });
  assert.equal(await G.sendEnquiry(KEY, good, fetchOf(429, {})), "busy");
  assert.equal(await G.sendEnquiry(KEY, good, fetchOf(400, {})), "check");
  assert.equal(await G.sendEnquiry("nope", good, fetchOf(200, { sent: true })), "fail");
  const html = read("index.html");
  assert.match(html, /class="hp" aria-hidden="true"><label for="ag-website">Website<\/label><input id="ag-website" tabindex="-1"/);
  assert.doesNotMatch(read("app.js"), /login|sign in/i);
});

// ---- Story 4: windshield QR
import { stickerTarget } from "../v.js";
import { route, cabNowText, cabFamilyView } from "../check.js";
import { CHECK_STRINGS, CHECK_LANGS } from "../check-i18n.js";
import { checkHash, readFamilyKeys, rememberFamilyKey } from "../passkeys.js";

const STK = "AbCdEfGhIjKlMnOpQrSt_-", SIG = "Zx9Yw8Vu7Ts6Rq5P";

test("story 4: the windshield QR opens the cab check with the signed token", () => {
  assert.equal(stickerTarget(`?t=${STK}.${SIG}`), `check.html#c${STK}.${SIG}`);
  assert.equal(stickerTarget(`?t=${STK}`), `check.html#c${STK}`);
  assert.equal(stickerTarget(`?t=../x`), "check.html#badcab");
  assert.equal(stickerTarget(""), "check.html#badcab");
  assert.deepEqual(route(`#c${STK}.${SIG}`), { kind: "cab", sticker: `${STK}.${SIG}` });
  assert.deepEqual(route(`#c${STK}`), { kind: "cab", sticker: STK });
  assert.equal(route(`#c${STK}.short`), null);
  assert.equal(checkHash(`#c${STK}.${SIG}`), `c${STK}.${SIG}`);
});

test("story 4: now driving, and the family's trip, in every language", () => {
  for (const l of CHECK_LANGS) {
    const t = CHECK_STRINGS[l];
    assert.match(cabNowText(t, { now: { active: true, state: "on_trip", driver: "Ravi" } }), /Ravi/);
    assert.match(cabNowText(t, { now: { active: true, state: "to_pickup", driver: "Ravi" } }), /Ravi/);
    assert.equal(cabNowText(t, { now: { active: false } }), t.cabNowIdle);
    assert.equal(cabFamilyView(t, { plate: "TS09 AB 1234" }), null);
    assert.equal(cabFamilyView(t, { family: "match", plate: "TS09 AB 1234" }).tone, "good");
    const o = cabFamilyView(t, { family: "other", plate: "TS09 ZZ 9999", familyBooked: ["TS09 AB 1234"] });
    assert.equal(o.tone, "bad"); assert.ok(o.alarm); assert.match(o.body, /TS09 AB 1234/); assert.match(o.body, /TS09 ZZ 9999/);
    for (const k of ["cabNowIdle", "cabFamMatch", "cabFamOther"]) assert.doesNotMatch(t[k], /\blive\b/i);
  }
});

test("story 4: family links are kept in this browser only, newest first, at most 5", () => {
  const m = new Map(); const store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  for (let i = 0; i < 7; i++) rememberFamilyKey(store, String(i).repeat(32));
  rememberFamilyKey(store, "not-a-key");
  const keys = readFamilyKeys(store);
  assert.equal(keys.length, 5); assert.equal(keys[0], "6".repeat(32));
});

// ---- Story 5: halt check (the passengers' page is check.html#k...)
test("story 5: the halt QR opens the name list; an expired code says so in every language", () => {
  const HEX = "a".repeat(32);
  assert.deepEqual(route(`#k${HEX}.${STK}`), { kind: "checkin", tour: HEX, code: STK });
  for (const l of CHECK_LANGS) assert.ok(CHECK_STRINGS[l].kOver.length > 10, l);
  assert.match(CHECK_STRINGS.en.kOver, /driver or guide/);
});

// ---- Story 6: a bill you can check
import { slipView, slipFacts, invoiceView, dayText, timeText, stampText } from "../check.js";

test("story 6: the duty slip QR opens its check; our date and time format", () => {
  assert.deepEqual(route(`#b${STK}`), { kind: "slip", id: STK });
  assert.equal(checkHash(`#b${STK}`), `b${STK}`);
  assert.equal(dayText("2027-01-11"), "11 Jan 2027");
  const at = Date.UTC(2027, 0, 11, 3, 0); // 8:30 am in India
  assert.equal(timeText(at), "8:30\u00A0am");
  assert.equal(stampText(at + 13 * 3600000), "11 Jan 2027, 9:30\u00A0pm");
});

test("story 6: valid and altered slips and invoices, every language", () => {
  const slip = { state: "matches", name: "RR Travels", ref: "938C4D81", day: "2027-01-11", customer: "L. P.", vehicle: "TS09 AB 1234", driver: "Ravi", startAt: Date.UTC(2027, 0, 11, 3, 0), endAt: Date.UTC(2027, 0, 11, 5, 0), odoStart: 12000, odoEnd: 12042, km: 42, hours: 2, charges: [{ kind: "toll", amount: 120 }] };
  for (const l of CHECK_LANGS) {
    const t = CHECK_STRINGS[l];
    assert.equal(slipView(t, slip).tone, "good");
    assert.equal(slipView(t, { state: "does_not_match", reason: "trip" }).body, t.slTripBody);
    assert.equal(slipView(t, { state: "does_not_match", reason: "changed" }).body, t.slChanged);
    assert.equal(slipView(t, { state: "broken" }).tone, "bad");
    assert.equal(slipView(t, { state: "unknown" }).title, t.slUnknown);
    assert.equal(invoiceView(t, { state: "does_not_match", reason: "trip" }).body, t.invTrip);
    const facts = slipFacts(t, slip).map(([, v]) => v);
    assert.ok(facts.includes("11 Jan 2027") && facts.includes("8:30\u00A0am") && facts.includes("10:30\u00A0am") && facts.includes("12,000 → 12,042") && facts.includes("42 km") && facts.includes("₹120"), `${l}: ${facts}`);
    for (const k of ["slMatches", "slChanged", "slTripBody", "slPrivacy"]) assert.doesNotMatch(t[k], /\blive\b/i);
  }
  assert.match(invoiceView(CHECK_STRINGS.en, { state: "matches", name: "RR Travels", number: "RR/26-27/0007", day: "2027-01-11" }).body, /11 Jan 2027/);
});

test("privacy: halt check is a headcount; names go with the trip; the QR only if turned on", () => {
  const html = read("privacy.html");
  const li = html.slice(html.indexOf('<li id="halt-check">'), html.indexOf("</li>", html.indexOf('<li id="halt-check">')));
  assert.match(li, /counts heads/);
  assert.match(li, /expected and counted numbers and the time/);
  assert.match(li, /Passenger names and the halt records are deleted with the trip/);
  assert.match(li, /Only if the travel company turns it on/);
  // No other line on the page says names are kept longer than the trip.
  const group = html.slice(html.indexOf("<strong>Group headcount</strong>"), html.indexOf("</li>", html.indexOf("<strong>Group headcount</strong>")));
  assert.match(group, /Deleted with the trip/);
  assert.doesNotMatch(group, /Kept with the booking/);
});

test("te/ta/kn: the day-period word, so a suffix never glues to am/pm", async () => {
  const V = await import("../hushmile-viewer.js");
  const at = (h, m) => { const d = new Date(2027, 0, 15, h, m); return d.getTime(); };
  V.setLanguage("te");
  assert.equal(V.clock(at(10, 20)), "ఉదయం 10:20");
  assert.equal(G.w("stopBoarded", { at: V.clock(at(10, 20)) }), "ఉదయం 10:20కి ఎక్కారు");
  assert.equal(V.clock(at(14, 5)), "మధ్యాహ్నం 2:05");
  assert.equal(V.clock(at(18, 30)), "సాయంత్రం 6:30");
  assert.equal(V.clock(at(21, 45)), "రాత్రి 9:45");
  V.setLanguage("kn");
  assert.equal(V.clock(at(10, 20)), "ಬೆಳಿಗ್ಗೆ 10:20");
  V.setLanguage("ta");
  assert.equal(V.clock(at(19, 0)), "இரவு 7:00");
  V.setLanguage("hi");
  assert.equal(V.clock(at(10, 20)), "10:20 am");
  // No word list glues a Latin am/pm to an Indian-language suffix.
  for (const lang of ["te", "ta", "kn"]) {
    V.setLanguage(lang);
    for (const [k, v] of Object.entries(WORDS114[lang])) {
      if (typeof v !== "string" || !/\{at\}[\u0900-\u0963\u0966-\u0DFF]/.test(v)) continue;
      assert.doesNotMatch(G.w(k, { at: V.clock(at(10, 20)) }), /[ap]m[\u0900-\u0DFF]/, `${lang}.${k}`);
    }
  }
  V.setLanguage("en");
});
