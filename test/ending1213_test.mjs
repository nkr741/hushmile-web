// node --test test/*.mjs
// 13 Dec 2026: the family page's ending ("Reached safe" stone with the time,
// one card with book-again, Share without link, code or phone), "Call the
// office" as a real button, the agency name near the top and the footer.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLanguage, viewState, agencyCard, LANGUAGES, clock } from "../hushmile-viewer.js";
import * as U from "../family-ux.js";
import { WORDS114 } from "../words114.js";

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const T0 = new Date(2026, 11, 13, 21, 42).getTime();
const trip = { name: "Ravi", from: "Hyderabad", to: "Vijayawada", totalKm: 120, speedKmh: 60, start: T0 - 3 * 3600000, points: [[17.38, 78.48], [16.51, 80.64]] };
const arrivedSpot = { km: 120, updatedAt: T0 - 60000, endAt: T0, end: "arrived", revoked: true, lat: 16.51, lng: 80.64, ag: { n: "Sri Travels", ph: "+91 98450 12345" } };
const NEW_KEYS = ["reachedSafe", "shareBtn", "shareCopied", "shareFail", "shareReached", "shareReachedNoTime", "footSentBy", "footSent", "footOwn"];

test("arrived: the stone turns into 'Reached safe' with the arrival time", () => {
  setLanguage("en");
  const s = viewState({ trip, spot: arrivedSpot, now: T0 + 60000 });
  assert.equal(s.arrived, true);
  assert.equal(s.arrivedAt, T0);
  const r = U.reachedView(s);
  assert.equal(r.label, "Reached safe");
  assert.equal(r.time, "9:42 pm");
  assert.equal(r.aria, "Reached safe · 9:42 pm");
  // A closed trip with no position left still says when, from its end time.
  const bare = viewState({ trip, spot: { revoked: true, end: "arrived", endAt: T0 }, closedTrip: true, now: T0 });
  assert.equal(U.reachedView(bare).time, clock(T0));
  // No time known: still "Reached safe", with no made-up time.
  const none = U.reachedView({ arrived: true });
  assert.deepEqual([none.label, none.time, none.aria], ["Reached safe", "", "Reached safe"]);
});

test("ended early, a stopped link and waiting stay neutral (no green stone)", () => {
  setLanguage("en");
  const early = viewState({ trip, spot: { km: 40, updatedAt: T0, endAt: T0, end: "ended", revoked: true }, now: T0 });
  assert.notEqual(early.arrived, true);
  assert.equal(U.reachedView(early), null);
  assert.equal(U.reachedView({ tone: "quiet", band: "Link stopped", sentence: "This link has ended." }), null);
  assert.equal(U.reachedView({ arrived: true, waiting: true }), null);
  assert.equal(U.reachedView(null), null);
  const live = viewState({ trip, spot: { km: 60, updatedAt: T0 - 60000, movedAt: T0 - 60000 }, now: T0 });
  assert.equal(U.reachedView(live), null);
});

test("the share text says who reached where and when, with no link, Journey Code or phone", () => {
  setLanguage("en");
  const s = viewState({ trip, spot: arrivedSpot, now: T0 + 60000 });
  assert.equal(U.shareText(s), "Ravi reached Vijayawada safe at 9:42 pm. Sent with Hushmile.");
  assert.equal(U.shareText({ arrived: true, arrivedName: "Ravi", arrivedTo: "Home" }), "Ravi reached Home safe. Sent with Hushmile.");
  // Even when a name or place was typed with a link, a code or a number in it.
  const odd = { arrived: true, arrivedAt: T0, arrivedName: "Ravi 98480 12345 ABCD-EFGH", arrivedTo: "https://watch.hushmile.com/#AB23-CD45.key Guntur www.example.com" };
  for (const lang of LANGUAGES) {
    setLanguage(lang);
    const text = U.reachedView(odd).share;
    assert.match(text, /Ravi/, lang);
    assert.match(text, /Guntur/, lang);
    assert.match(text, /Hushmile/, lang);
    assert.doesNotMatch(text, /https?:|www\.|hushmile\.com|#|AB23|ABCD-EFGH|\d{5}|\+91/, `${lang}: ${text}`);
  }
  setLanguage("en");
  assert.equal(U.scrub("Call 98480 12345 Ravi"), "Call Ravi");
  assert.equal(U.scrub("Hotel Taj, Banjara Hills"), "Hotel Taj, Banjara Hills");
});

test("Share uses the phone's share sheet, else copies with a 'Copied' note", async () => {
  setLanguage("en");
  const shared = [];
  assert.equal(await U.shareOut("hi", { share: async (d) => shared.push(d) }), "shared");
  assert.deepEqual(shared, [{ text: "hi" }], "text only: no url field");
  const abort = Object.assign(new Error("closed"), { name: "AbortError" });
  assert.equal(await U.shareOut("hi", { share: async () => { throw abort; } }), "cancelled");
  const copied = [];
  const clip = { clipboard: { writeText: async (t) => copied.push(t) } };
  assert.equal(await U.shareOut("hi", clip), "copied");
  assert.equal(await U.shareOut("hi", { ...clip, share: async () => { throw new Error("NotAllowed"); } }), "copied");
  assert.deepEqual(copied, ["hi", "hi"]);
  assert.equal(await U.shareOut("hi", {}), "fail");
  assert.equal(await U.shareOut("hi", { clipboard: { writeText: async () => { throw new Error("x"); } } }), "fail");
  assert.equal(U.shareNote("copied"), "Copied. Paste it in a message.");
  assert.equal(U.shareNote("fail"), "Could not copy. Try again.");
  assert.equal(U.shareNote("shared"), "");
  assert.equal(U.shareNote("cancelled"), "");
});

test("'Call the office' only when the office phone exists, never the driver's or traveller's", () => {
  setLanguage("en");
  const withPhone = viewState({ trip, spot: { km: 60, updatedAt: T0 - 60000, movedAt: T0 - 60000, ag: { n: "Sri Travels", ph: "+91 98450 12345" } }, now: T0 });
  assert.deepEqual(U.officeCall(withPhone), { label: "Call the office", href: "tel:+919845012345" });
  const noPhone = viewState({ trip, spot: { km: 60, updatedAt: T0 - 60000, movedAt: T0 - 60000, ag: { n: "Sri Travels" } }, now: T0 });
  assert.equal(U.officeCall(noPhone), null);
  assert.equal(U.officeCall({ agency: agencyCard({ ag: { n: "A", ph: "12" } }) }), null, "too short to dial");
  assert.equal(U.officeCall({}), null);
  // An SOS with the traveller's phone does not make an office button.
  const sos = viewState({ trip, spot: { km: 60, updatedAt: T0 - 60000, sos: true, ph: "+91 90000 11111", lat: 17, lng: 78 }, now: T0 });
  assert.equal(U.officeCall(sos), null);
  for (const lang of LANGUAGES) {
    setLanguage(lang);
    assert.ok(U.officeCall(withPhone).label.length > 0, lang);
  }
  setLanguage("en");
  // The page: a real 48px button under the status card, and the agency box no longer has the call link.
  const html = read("index.html");
  assert.match(html, /<\/section>\n\s*<section id="again"[\s\S]*?<\/form><\/section>\n\s*<a id="office-call" class="office-call" hidden><\/a>/);
  assert.match(html, /\.office-call \{[^}]*min-height: 48px/);
  const app = read("app.js");
  assert.match(app, /paintOfficeCall\(officeCall\(state\)\)/);
  assert.doesNotMatch(app.slice(app.indexOf("function paintAgency"), app.indexOf("function paintOfficeCall")), /card\.call/);
  assert.doesNotMatch(read("family-ux.js"), /\.sos\b|\.ph\b|\.call\.href = |driverPhone/);
});

test("the agency name sits large near the top; trip first, then the family link", () => {
  setLanguage("en");
  const s = viewState({ trip, spot: { km: 60, updatedAt: T0, ag: { n: "Sri Travels" } }, now: T0 });
  assert.equal(U.agencyName(s, null), "Sri Travels");
  assert.equal(U.agencyName({}, { bookAgain: { agency: "RR Travels" } }), "RR Travels");
  assert.equal(U.agencyName(null, null), "");
  assert.equal(U.bookedWith("Sri Travels"), "Booked with Sri Travels");
  assert.equal(U.bookedWith(""), "");
  const html = read("index.html");
  assert.match(html, /<\/header>\n\s*<section id="sos"[^\n]*<\/section>\n\s*<p id="booked-with" class="booked-with" hidden><\/p>/);
  assert.match(html, /\.booked-with \{[^}]*font-size: 1\.35rem; font-weight: 800/);
});

test("footer: 'Sent with Hushmile by {agency}' and the app's store page, in every language", () => {
  const seen = new Set();
  for (const lang of LANGUAGES) {
    setLanguage(lang);
    const by = U.footerParts("Sri Travels");
    const plain = U.footerParts("");
    assert.match(by.lead, /Hushmile/, lang);
    assert.match(by.lead, /Sri Travels/, lang);
    assert.match(plain.lead, /Hushmile/, lang);
    assert.doesNotMatch(plain.lead, /\{agency\}|undefined/, lang);
    assert.ok(by.link.length > 0, lang);
    assert.equal(by.href, "https://play.google.com/store/apps/details?id=app.hushmile.journey");
    seen.add(by.link);
  }
  assert.equal(seen.size, 5, "each language has its own words");
  setLanguage("en");
  assert.deepEqual(U.footerParts("Sri Travels"), { lead: "Sent with Hushmile by Sri Travels.", link: "Share your own trips free.", href: U.PLAY_URL });
  assert.equal(U.footerParts("").lead, "Sent with Hushmile.");
  const html = read("index.html");
  assert.match(html, /<a id="get-app" href="https:\/\/play\.google\.com\/store\/apps\/details\?id=app\.hushmile\.journey" rel="noopener noreferrer">Share your own trips free\.<\/a>/);
  // The privacy note stays.
  assert.match(html, /<p class="note"><span id="note-text">View only\. [^<]*<\/span><a id="privacy" href="\.\/privacy\.html">Privacy<\/a><\/p>/);
});

test("every new word is in all five languages, with the same holes, in each script", () => {
  const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  const scripts = { hi: /[ऀ-ॿ]/, te: /[ఀ-౿]/, ta: /[஀-௿]/, kn: /[ಀ-೿]/ };
  for (const key of NEW_KEYS) {
    assert.ok(WORDS114.en[key], `en.${key}`);
    for (const lang of ["hi", "te", "ta", "kn"]) {
      const text = WORDS114[lang][key];
      assert.ok(text, `${lang}.${key}`);
      assert.notEqual(text, WORDS114.en[key], `${lang}.${key}`);
      assert.equal(holes(text), holes(WORDS114.en[key]), `${lang}.${key}`);
      assert.match(text, scripts[lang], `${lang}.${key}`);
    }
  }
  for (const lang of ["en", "hi", "te", "ta", "kn"]) {
    assert.match(WORDS114[lang].shareReached, /\{name\}[\s\S]*\{to\}|\{to\}[\s\S]*\{name\}/, lang);
    assert.match(WORDS114[lang].shareReached, /\{time\}/, lang);
    assert.doesNotMatch(WORDS114[lang].shareReached + WORDS114[lang].shareReachedNoTime, /https?:|\{code\}|\{phone\}|\{link\}/, lang);
  }
});

test("the page: green stone with a gentle entrance that respects reduced motion, one ending card", () => {
  const html = read("index.html");
  assert.match(html, /\.stone\.reached \{[^}]*--tone-g: var\(--calm-g\)[^}]*animation: hm-reached/);
  assert.match(html, /@keyframes hm-reached/);
  assert.match(html, /@media \(prefers-reduced-motion: reduce\) \{ \.stone\.reached \{ animation: none; \} \}/);
  assert.match(html, /id="ending" class="ending" hidden><button type="button" id="share-btn"/);
  assert.match(html, /#again\.joined \{/);
  const app = read("app.js");
  assert.match(app, /stone\.classList\.toggle\("reached", !!reached\)/);
  assert.match(app, /\$\("again-title"\)\.hidden = joined/);
  // Every element app.js asks for is on the page.
  for (const [, id] of app.matchAll(/\$\("([\w-]+)"\)/g)) assert.match(html, new RegExp(`id="${id}"`), id);
});
