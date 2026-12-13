// node --test test/  (office cab page: cab alerts and the confirm ask)
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { CAB_LANGS, CAB_STRINGS } from "../cab-i18n.js";
import { alertView, answerText, boardView, changeText, checkChange, failText, istDay, keepLooking, nextView, pickLang, post, rateLink, route, writeFail } from "../cab.js";

const HEX = "0123456789abcdef0123456789abcdef";
const clock = (ms) => (ms ? `T${ms}` : "");
const holes = (s) => [...String(s).matchAll(/\$\{a\.(\w+)/g)].map((m) => m[1]).sort().join(",");

test("links open the right page, anything else is refused", () => {
  assert.deepEqual(route(`#e${HEX}`), { kind: "alert", key: HEX });
  assert.deepEqual(route(`n${HEX}`), { kind: "confirm", key: HEX });
  for (const bad of ["", "#", `#e${HEX}0`, `#e${HEX.slice(1)}`, `#e${HEX.toUpperCase()}`, `#r${HEX}`, `#n${HEX}<script>`, `#e${HEX}#x`]) assert.equal(route(bad), null, bad);
});

test("every language has every string with the same placeholders, in its own script", () => {
  const scripts = { hi: /[ऀ-ॿ]/, te: /[ఀ-౿]/, ta: /[஀-௿]/, kn: /[ಀ-೿]/ };
  assert.deepEqual(CAB_LANGS, ["en", "hi", "te", "ta", "kn"]);
  for (const lang of CAB_LANGS.slice(1)) {
    for (const [key, v] of Object.entries(CAB_STRINGS.en)) {
      const w = CAB_STRINGS[lang][key];
      assert.ok(w, `${lang} ${key} missing`);
      assert.equal(typeof w, typeof v, `${lang} ${key} kind`);
      assert.equal(holes(w), holes(v), `${lang} ${key} placeholders`);
      const text = typeof w === "function" ? w({ time: "9:00", min: 4, name: "Asha", client: "Acme", day: "Mon", place: "Gate 2", reason: "far" }) : w;
      assert.match(text, scripts[lang], `${lang} ${key}`);
    }
    assert.equal(Object.keys(CAB_STRINGS[lang]).length, Object.keys(CAB_STRINGS.en).length, `${lang} has extra keys`);
  }
});

test("no tracking words, no place words in the cab strings", () => {
  for (const s of Object.values(CAB_STRINGS.en).map((v) => (typeof v === "function" ? v({ time: "t", min: 1, name: "n", client: "c", day: "d", place: "p", reason: "r" }) : v))) {
    assert.doesNotMatch(s, /\blive\b|real-time|address|track/i, s);
  }
});

test("each cab state reads right, with the minutes and times", () => {
  const t = CAB_STRINGS.en;
  assert.equal(alertView(t, { state: "booked", plannedAt: 100 }, clock).body, "Your cab is booked for about T100. This page will show when it starts.");
  assert.equal(alertView(t, { state: "started" }, clock).body, t.startedBody);
  assert.match(alertView(t, { state: "started", etaMin: 12.4 }, clock).body, /about 12 minutes/);
  const near = alertView(t, { state: "near", etaMin: 0 }, clock);
  assert.equal(near.tone, "good");
  assert.match(near.body, /about 1 minutes|about 1 minute/);
  assert.match(alertView(t, { state: "near" }, clock).body, /about 5 minutes/);
  assert.equal(alertView(t, { state: "arrived", arrivedAt: 7, direction: "login" }, clock).title, t.arrived);
  assert.match(alertView(t, { state: "arrived", arrivedAt: 7, direction: "login" }, clock).body, /pickup point at T7/);
  assert.equal(alertView(t, { state: "arrived", arrivedAt: 7, direction: "logout" }, clock).title, t.dropped);
  assert.equal(alertView(t, { state: "on_board" }, clock).title, t.onBoard);
  assert.equal(alertView(t, { state: "dropped" }, clock).title, t.dropped);
  assert.equal(alertView(t, { state: "done" }, clock).title, t.done);
  assert.equal(alertView(t, { state: "missed" }, clock).tone, "warn");
  assert.equal(alertView(t, { state: "cancelled" }, clock).title, t.cancelled);
  assert.equal(alertView(t, { state: "gone" }, clock).title, t.gone);
  assert.equal(alertView(t, { state: "anything" }, clock).title, t.gone);
});

test("the page looks again only while the trip can still change", () => {
  for (const s of ["booked", "started", "near"]) assert.equal(keepLooking({ state: s }), true, s);
  assert.equal(keepLooking({ state: "arrived", direction: "login" }), true, "waits for on board");
  assert.equal(keepLooking({ state: "arrived", direction: "logout" }), false);
  for (const s of ["on_board", "dropped", "done", "missed", "cancelled", "gone"]) assert.equal(keepLooking({ state: s }), false, s);
});

test("answers and failures", () => {
  const t = CAB_STRINGS.en;
  assert.equal(answerText(t, "yes"), t.saidYes);
  assert.equal(answerText(t, "no"), t.saidNo);
  assert.equal(answerText(t, ""), "");
  assert.equal(failText(t, 0), t.offline);
  assert.equal(failText(t, 429), t.busy);
  assert.equal(failText(t, 410), t.expired);
  assert.equal(failText(t, 404), t.badLink);
  assert.equal(pickLang(null, ["te-IN"]), "te");
  assert.equal(pickLang("kn", ["te"]), "kn");
  assert.equal(pickLang(null, ["fr"]), "en");
});

test("post sends only the key to the public endpoint", async () => {
  let seen;
  const fake = async (url, init) => { seen = { url, init }; return { status: 200, json: async () => ({ state: "booked" }) }; };
  const r = await post("/cab/alert", { key: HEX }, fake);
  assert.equal(r.status, 200);
  assert.equal(seen.url, "https://api.hushmile.com/v1/cab/alert");
  assert.deepEqual(JSON.parse(seen.init.body), { key: HEX });
  const down = await post("/cab/alert", { key: HEX }, async () => { throw new Error("offline"); });
  assert.deepEqual(down, { status: 0, body: {} });
});

test("the page keeps a strict content policy and no outside scripts", () => {
  const html = readFileSync(new URL("../cab.html", import.meta.url), "utf8");
  assert.match(html, /default-src 'none'; script-src 'self'/);
  assert.match(html, /connect-src https:\/\/api\.hushmile\.com;/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(html, /https?:\/\/(?!api\.hushmile\.com)[^"' ]+\.js/);
  const js = readFileSync(new URL("../cab.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /innerHTML|localStorage\.setItem\("hushmile-key/);
  // Where the employee is: read only inside hereNow, and hereNow only runs from a tap.
  const geo = [...js.matchAll(/navigator\.geolocation/g)].map((m) => m.index);
  const here = js.indexOf("function hereNow()");
  assert.ok(here > 0 && geo.length > 0);
  for (const i of geo) assert.ok(i > here && i < js.indexOf("\n  }\n", here), "geolocation outside hereNow");
  const lines = js.split("\n");
  lines.forEach((l, i) => {
    if (!l.includes("hereNow()") || l.includes("function hereNow")) return;
    assert.match(lines.slice(Math.max(0, i - 4), i + 1).join("\n"), /onclick/, `hereNow called outside a tap: ${l.trim()}`);
  });
  assert.match(js, /href: "tel:112"/);
  assert.doesNotMatch(js, /watchPosition/);
});

test("boarding code, next shift, pickup change and help texts", () => {
  const t = CAB_STRINGS.en;
  assert.equal(rateLink(HEX), `./check.html#r${HEX}`);
  assert.equal(boardView(t, null), null);
  assert.deepEqual(boardView(t, { state: "show", code: "0427" }), { tone: "good", title: t.board, code: "0427", body: t.boardBody });
  assert.equal(boardView(t, { state: "show", code: "<b>" }), null);
  assert.equal(boardView(t, { state: "checked" }).body, t.boardChecked);
  assert.equal(boardView(t, { state: "locked" }).tone, "warn");
  const fmt = (ms) => [ms > 500 ? "Tue" : "Mon", `T${ms}`];
  assert.equal(nextView(t, null, fmt), null);
  const open = nextView(t, { shiftAt: 100, cutoff: 40, direction: "login", canChange: true }, fmt);
  assert.equal(open.button, "notComing");
  assert.equal(open.said, "");
  assert.match(open.line, /Mon/);
  assert.ok(open.line.startsWith(`${t.pickup}: `), open.line);
  assert.match(open.note, /T40/);
  const no = nextView(t, { shiftAt: 900, cutoff: 40, direction: "login", answer: "no", canChange: true }, fmt);
  assert.equal(no.button, "coming");
  assert.equal(no.said, t.saidNotComing);
  assert.match(no.note, /T40 \(Mon\)/);
  const late = nextView(t, { shiftAt: 100, cutoff: 40, answer: "yes", canChange: false }, fmt);
  assert.equal(late.button, undefined);
  assert.equal(late.note, t.tooLate);
  const day = (d) => `D:${d}`;
  assert.equal(changeText(t, null, day), "");
  assert.match(changeText(t, { state: "waiting", place: "Gate 2", fromDay: "2026-12-20" }, day), /Gate 2.*D:2026-12-20/);
  assert.match(changeText(t, { state: "accepted", place: "Gate 2", fromDay: "2026-12-20" }, day), /yes/);
  assert.match(changeText(t, { state: "declined", place: "Gate 2", reason: "too far" }, day), /too far/);
  const now = Date.parse("2026-12-13T20:00:00Z"); // 01:30 on the 14th in India
  assert.equal(istDay(now), "2026-12-14");
  assert.equal(istDay(now, 1), "2026-12-15");
  assert.equal(checkChange(t, " a ", "2026-12-15", now), t.changeNeedPlace);
  assert.equal(checkChange(t, "Gate 2", "2026-12-13", now), t.changeNeedDay);
  assert.equal(checkChange(t, "Gate 2", istDay(now, 61), now), t.changeNeedDay);
  assert.equal(checkChange(t, "Gate 2", istDay(now, 60), now), "");
  assert.equal(writeFail(t, 409, { error: "too_late" }), t.tooLate);
  assert.equal(writeFail(t, 409, { error: "not_running" }), t.notRunning);
  assert.equal(writeFail(t, 429, { error: "too_soon" }), t.helpSoon);
  assert.equal(writeFail(t, 429, {}), t.tooMany);
  assert.equal(writeFail(t, 0, {}), t.offline);
  for (const lang of CAB_LANGS) assert.match(CAB_STRINGS[lang].emergency + CAB_STRINGS[lang].call112, /112/, lang);
});
