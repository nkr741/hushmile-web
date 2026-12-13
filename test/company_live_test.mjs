// node --test test/  (corporate Phase 2: the company security desk page)
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { CL_LANGS, CL_OWN, CL_SHARED, CL_STRINGS } from "../company-live-i18n.js";
import { CM_STRINGS } from "../company-money-i18n.js";
import { LOUD, ageText, alertView, authOf, clock, companyPageLink, failText, fmt, kindWord, newAlerts, pickLang, pollDelay, post, roleWord, route, savedSession, seesDesk, signInError, tripView, watchLine } from "../company-live.js";

const HEX = "0123456789abcdef0123456789abcdef";
const en = CL_STRINGS.en;
const holes = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
// 15 Jan 2027, 1:00 pm India time.
const NOW = Date.UTC(2027, 0, 15, 7, 30);

// The answer POST /v1/client/company/live gives (server/api/corp117_watch_portal.go).
const live = {
  agency: "Hill Travels", customer: "Orbit Systems", role: "security", at: NOW, pollSec: 25,
  trips: [
    { ref: 1, vehicle: "TS09 AB 1234", driver: "Ravi", direction: "pickup", office: "HITEC City", depart: NOW - 1800e3, next: 2, stops: 3, ageSec: 40, state: "off_route" },
    { ref: 2, vehicle: "TS09 CD 5678", driver: "Suresh", direction: "drop", office: "HITEC City", depart: NOW + 3600e3, next: 1, stops: 4, ageSec: -1, state: "not_started" },
  ],
  alerts: [
    { id: 41, kind: "sos", since: NOW - 60e3, raised: NOW - 60e3, vehicle: "TS09 AB 1234", trip: 1 },
    { id: 40, kind: "route", since: NOW - 600e3, raised: NOW - 540e3, vehicle: "TS09 AB 1234", farM: 1240, trip: 1, ackedAt: NOW - 300e3 },
    { id: 33, kind: "silence", since: NOW - 7200e3, raised: NOW - 7000e3, cleared: NOW - 6000e3, vehicle: "TS09 CD 5678" },
    { id: 30, kind: "checkin", since: NOW - 9000e3, raised: NOW - 9000e3, vehicle: "TS09 CD 5678" },
  ],
  watch: { on: true, km: 1, stopMin: 5, nightOnly: false },
};

test("ways in: the company link, or a sign-in whose role sees the desk", () => {
  assert.deepEqual(route(`#m${HEX}`), { key: HEX });
  for (const bad of ["", `#m${HEX}0`, `#c${HEX}`, `#m${HEX}<script>`]) assert.equal(route(bad), null, bad);
  assert.equal(companyPageLink({ key: HEX }), `./company.html#m${HEX}`);
  assert.equal(companyPageLink(null), "./company.html");
  const a = { session: HEX, customer: "Orbit Systems", role: "security", sees: ["trips", "incidents", "live"], expiresAt: NOW + 3600e3 };
  assert.deepEqual(savedSession(JSON.stringify(a), NOW), a);
  assert.equal(savedSession(JSON.stringify({ ...a, expiresAt: NOW - 1 }), NOW), null);
  assert.equal(savedSession("{", NOW), null);
  assert.ok(seesDesk({ key: HEX }));
  assert.ok(seesDesk(a));
  assert.ok(!seesDesk({ ...a, role: "finance", sees: ["invoices", "pos"] }));
  assert.ok(!seesDesk(null));
  assert.deepEqual(authOf({ key: HEX }), { key: HEX });
  assert.deepEqual(authOf(a), { session: HEX });
  assert.equal(fmt(en.signedInAs, { customer: "Orbit Systems", role: roleWord(en, "security") }), "Signed in: Orbit Systems · Security");
});

test("a running trip: cab, first name, run, office, next stop number, last update, state", () => {
  const v = tripView(en, live.trips[0], "en");
  assert.equal(v.head, "Trip 1 · TS09 AB 1234 · Ravi");
  assert.equal(v.line, "Pickup run · Office: HITEC City");
  assert.equal(v.progress, "Next stop: 2 of 3");
  assert.equal(v.age, "Last update just now");
  assert.equal(v.state, "Off the route");
  assert.equal(v.tone, "warn");
  const later = tripView(en, live.trips[1], "en");
  assert.equal(later.state, "Not started");
  assert.equal(later.age, "");
  assert.match(later.line, /^Drop run · Office: HITEC City · Leaves at 2:00 pm$/);
  assert.equal(tripView(en, { ...live.trips[0], next: 0 }, "en").progress, "All stops done");
  assert.equal(tripView(en, { ...live.trips[0], state: "sos" }, "en").tone, "bad");
  assert.equal(tripView(en, { ...live.trips[0], vehicle: "TS09AB1234" }, "en").head, "Trip 1 · TS09 AB 1234 · Ravi");
  assert.equal(ageText(en, 125), "Last update 2 min ago");
  assert.equal(ageText(en, 7300), "Last update over 2 h ago");
  assert.equal(ageText(en, -1), "No update yet");
});

test("alerts: raised, cleared or still open, how far, and when the travel office saw it", () => {
  const sos = alertView(en, live.alerts[0], "en");
  assert.equal(sos.head, "SOS alert · TS09 AB 1234 · Trip 1");
  assert.deepEqual(sos.lines, ["Raised at 12:59 pm", "Still open", "Your travel office has not marked it as seen yet"]);
  assert.equal(sos.tone, "bad");
  const off = alertView(en, live.alerts[1], "en");
  assert.deepEqual(off.lines, ["Raised at 12:51 pm", "Still open", "About 1.2 km off the route", "Your travel office saw it at 12:55 pm"]);
  assert.equal(off.tone, "warn");
  const quiet = alertView(en, live.alerts[2], "en");
  assert.equal(quiet.head, "No update from the cab · TS09 CD 5678");
  assert.equal(quiet.lines[1], "Cleared at 11:20 am");
  assert.equal(quiet.tone, "quiet");
  // A missed check-in is a one-off: never "still open".
  assert.ok(!alertView(en, live.alerts[3], "en").lines.includes(en.stillOpen));
  for (const k of ["sos", "silence", "route", "stop", "checkin", "late", "help"]) for (const l of CL_LANGS) assert.notEqual(kindWord(CL_STRINGS[l], k), CL_STRINGS[l].alertsTitle, `${l}.${k}`);
});

test("only a new open SOS, route or stop alert rings, and never what was there on opening", () => {
  let got = newAlerts(new Set(), live.alerts, true);
  assert.deepEqual(got.ring, []);
  assert.deepEqual([...got.seen].sort(), [30, 33, 40, 41]);
  const next = [
    { id: 45, kind: "stop", raised: NOW + 30e3, vehicle: "TS09 AB 1234" },
    { id: 44, kind: "late", raised: NOW + 20e3, vehicle: "TS09 CD 5678" },
    { id: 43, kind: "route", raised: NOW + 10e3, cleared: NOW + 20e3, vehicle: "TS09 CD 5678" },
    ...live.alerts,
  ];
  got = newAlerts(got.seen, next, false);
  assert.deepEqual(got.ring.map((a) => a.id), [45]);
  assert.deepEqual(newAlerts(got.seen, next, false).ring, [], "rings once");
  assert.deepEqual([...LOUD].sort(), ["help", "route", "sos", "stop"]);
});

test("reads every 20 to 30 seconds", () => {
  assert.equal(pollDelay(25), 25000);
  assert.equal(pollDelay(5), 20000);
  assert.equal(pollDelay(300), 30000);
  assert.equal(pollDelay(undefined), 25000);
});

test("the route watch in one line", () => {
  assert.equal(watchLine(en, live.watch), "Route watch: an alert when a cab is more than 1 km off the route or stops for more than 5 min away from the stops.");
  assert.match(watchLine(en, { on: true, km: 2.5, stopMin: 10, nightOnly: true }), /2\.5 km.*10 min.*Only at night\.$/);
  assert.equal(watchLine(en, { on: false }), en.watchOff);
  assert.equal(watchLine(en, null), "");
});

test("errors read in plain words", () => {
  assert.equal(failText(en, { status: 0 }), en.offline);
  assert.equal(failText(en, { status: 401 }), en.signInAgain);
  assert.equal(failText(en, { status: 403 }), en.nothingForRole);
  assert.equal(failText(en, { status: 404 }), en.badLink);
  assert.equal(failText(en, { status: 410 }), en.offLink);
  assert.equal(failText(en, { status: 429 }), en.busy);
  assert.equal(signInError(en, { status: 400, body: { error: "bad_email" } }), en.badEmail);
  assert.equal(signInError(en, { status: 503, body: {} }), en.noEmailSignIn);
});

test("reads go to the API as POST with the key or the sign-in", async () => {
  const seen = [];
  const fake = async (url, init) => { seen.push([url, init.method, JSON.parse(init.body)]); return { status: 200, json: async () => live }; };
  assert.deepEqual(await post("/client/company/live", { key: HEX }, fake), { status: 200, body: live });
  assert.deepEqual(seen, [["https://api.hushmile.com/v1/client/company/live", "POST", { key: HEX }]]);
  assert.deepEqual(await post("/client/company/live", {}, async () => { throw new Error("offline"); }), { status: 0, body: {} });
});

test("strings: five languages, same keys and placeholders, translated, plain words", () => {
  assert.deepEqual(CL_LANGS, ["en", "hi", "te", "ta", "kn"]);
  const keys = Object.keys(en).sort();
  for (const l of CL_LANGS) {
    const t = CL_STRINGS[l];
    assert.deepEqual(Object.keys(t).sort(), keys, l);
    for (const k of keys) {
      assert.ok(typeof t[k] === "string" && t[k].trim(), `${l}.${k} empty`);
      assert.equal(holes(t[k]), holes(en[k]), `${l}.${k} placeholders`);
      assert.ok(!/real-time|live tracking/i.test(t[k]), `${l}.${k}`);
    }
    for (const k of Object.keys(CL_OWN.en)) if (l !== "en") assert.notEqual(t[k], en[k], `${l}.${k} not translated`);
    // the sign-in words are the money pages' own
    for (const k of CL_SHARED) assert.equal(t[k], CM_STRINGS[l][k], `${l}.${k}`);
    for (const v of [tripView(t, live.trips[0], l), tripView(t, live.trips[1], l)]) for (const s of Object.values(v)) assert.ok(!/\{\w+\}/.test(s), `${l} trip ${s}`);
    for (const a of live.alerts) for (const s of [alertView(t, a, l).head, ...alertView(t, a, l).lines]) assert.ok(!/\{\w+\}/.test(s), `${l} alert ${s}`);
    assert.ok(!/\{\w+\}/.test(watchLine(t, { on: true, km: 1, stopMin: 5, nightOnly: true })), l);
    assert.ok(clock(NOW, l).length > 0, l);
  }
  assert.equal(pickLang("te", ["hi-IN"]), "te");
  assert.equal(pickLang(null, ["fr-FR", "kn-IN"]), "kn");
});

test("the page: strict CSP, the API only, one module script, nothing sent, no names or numbers", () => {
  const html = readFileSync(new URL("../company-live.html", import.meta.url), "utf8");
  assert.match(html, /connect-src https:\/\/api\.hushmile\.com;/);
  assert.match(html, /default-src 'none'/);
  assert.match(html, /<script type="module" src="\.\/company-live\.js"><\/script>/);
  assert.equal((html.match(/<script/g) || []).length, 1);
  assert.match(html, /<a id="company-page" href="\.\/company\.html">/);
  const js = readFileSync(new URL("../company-live.js", import.meta.url), "utf8");
  assert.ok(!/innerHTML|eval\(|new Function/.test(js));
  assert.ok(!/wa\.me|mailto:|sendMessage|sms:/.test(js), "nothing is sent from the portal");
  // It reads only the live endpoint and the sign-in; no position, no phone, no booking id shown.
  assert.deepEqual([...new Set([...js.matchAll(/post\("(\/client\/company\/[a-z/]+)"/g)].map((m) => m[1]))].sort(), ["/client/company/live", "/client/company/signin", "/client/company/signin/verify", "/client/company/signout"]);
  assert.ok(!/\.lat\b|\.lng\b|\.phone\b|\.booking\b/.test(js));
  // Sound and pop-ups only after the button: the permission is asked inside its click.
  assert.match(js, /onclick: async \(\) => \{[\s\S]*Notification\.requestPermission\(\)/);
  assert.equal((js.match(/requestPermission/g) || []).length, 1);
  // It stops reading while the page is hidden.
  assert.match(js, /visibilitychange/);
  assert.match(js, /if \(document\.hidden\) \{ stop\(\);/);
});

test("an employee's help request is a one-off that still reads as urgent", () => {
  const t = en;
  const v = alertView(t, { kind: "help", vehicle: "TS09AB1234", raised: Date.UTC(2026, 11, 13, 4, 30), cleared: Date.UTC(2026, 11, 13, 4, 30), trip: 2 }, "en");
  assert.equal(v.tone, "bad");
  assert.ok(v.head.startsWith(t.kindHelp));
  for (const lang of CL_LANGS) assert.ok(CL_STRINGS[lang].kindHelp, lang);
});
