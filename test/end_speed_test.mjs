// node --test test/
import assert from "node:assert/strict";
import test from "node:test";
import * as viewer from "../hushmile-viewer.js";
import { readFileSync } from "node:fs";
import { delayReason, endSentence, roadLines, setLanguage, viewState } from "../hushmile-viewer.js";
import { STRINGS } from "../i18n.js";
const t = (l) => STRINGS[l];

const points = [[17.41, 78.37], [17.415, 78.41]];
const trip = { name: "Naveen", from: "Lanco Hills Rd", to: "Lakshmi Nagar Colony", start: 0, totalKm: 10.5, speedKmh: 30, points };

test("an arrival far from the destination is shown as an end, with the distance", () => {
  setLanguage("en");
  const end = endSentence({ revoked: true, end: "ended", endSaid: "arrived", endAwayKm: 7.0, endAt: Date.UTC(2026, 9, 23, 6, 1) }, trip, "Naveen", trip.to);
  assert.equal(end.arrived, false);
  assert.match(end.sentence, /tapped I've arrived at .*, about 7\.0 km from Lakshmi Nagar Colony/);
  // A 1.3.5 phone sent only arrived:true; its last point was 7 km away.
  const legacy = endSentence({ revoked: true, arrived: true, lat: 17.412, lng: 78.345, at: 1 }, trip, "Naveen", trip.to);
  assert.equal(legacy.arrived, false);
  const there = endSentence({ revoked: true, arrived: true, lat: 17.4151, lng: 78.4099, at: 1 }, trip, "Naveen", trip.to);
  assert.equal(there.arrived, true);
});

test("ended elsewhere and expired read differently", () => {
  setLanguage("en");
  assert.match(endSentence({ end: "ended", endAt: 5, endPlace: "Shaikpet Flyover" }, trip, "Naveen", trip.to).sentence, /^Naveen ended the journey near Shaikpet Flyover at /);
  assert.match(endSentence({ end: "expired", endAt: 5 }, trip, "Naveen", trip.to).sentence, /older app version/);
  const state = viewState({ trip, spot: { km: 3, revoked: true, end: "ended", endAt: 5, endPlace: "X", updatedAt: 5 }, now: 10 });
  assert.equal(state.title, "Tracking stopped");
  assert.equal(state.speed, null, "no speed once the trip has stopped");
});

test("speed now for families, only while moving and fresh (app 1.1.5, Naveen 14 Dec 2026)", () => {
  const now = 1_000_000_000;
  const moving = { km: 3, updatedAt: now - 60000, kmh: 40.4, moving: true, speedConsent: true, movingAt: now - 60000 };
  const words = { en: "Speed now: 40 km/h", te: "40", hi: "40", ta: "40", kn: "40" };
  for (const lang of ["en", "te", "hi", "ta", "kn"]) {
    setLanguage(lang);
    const state = viewState({ trip, spot: moving, now });
    assert.equal(state.speed, 40);
    assert.doesNotMatch(state.sentence, /km\/h/, "the speed is its own line, never in the sentence");
    assert.ok(t(lang).webSpeedNow({ kmh: 40 }).includes(words[lang]));
  }
  setLanguage("en");
  assert.equal(viewer.speedNow({ ...moving, moving: false }, now), null, "stopped: no speed");
  assert.equal(viewer.speedNow({ ...moving, movingAt: now - 3 * 60000 }, now), null, "old update: no speed");
  assert.equal(viewer.speedNow({ km: 3, kmh: 40, updatedAt: now }, now), null, "older phone without moving: no speed");
  assert.equal(viewer.speedNow({ ...moving, kmh: 400 }, now), null, "nonsense: no speed");
  assert.equal(viewer.speedNow({ ...moving, speedConsent: false }, now), null, "declined");
  assert.equal(viewer.speedNow({ ...moving, speedConsent: undefined }, now), null, "legacy: no explicit proof");
  assert.equal(viewer.speedNow({ ...moving, speedConsent: "true" }, now), null, "not a Boolean consent");
  assert.equal(viewer.speedNow({ ...moving, movingAt: NaN }, now), null, "invalid fix time");
  assert.equal(viewer.speedNow(null, now), null);
  const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(page, /id="speed" hidden/);
});

test("road facts and Google traffic as the late reason (app 1.4.0); older phones show none", () => {
  setLanguage("en");
  const now = Date.UTC(2026, 9, 23, 8, 0);
  const late = { ...trip, start: now - 4 * 3600000 };
  const spot = { km: 3, updatedAt: now - 60000, movedAt: now - 60000, road: "NH 65", toward: "Vijayawada", via: "NH 65", why: "traffic", whyPlace: "Suryapet", lateMin: 40 };
  const state = viewState({ trip: late, spot, now });
  assert.deepEqual(state.roads.slice(0, 2), ["On NH 65 towards Vijayawada", "Via NH 65"]);
  assert.match(state.sentence, /Heavy traffic near Suryapet/);
  assert.deepEqual(viewState({ trip, spot: { km: 3, updatedAt: now - 60000 }, now }).roads, []);
  const ride = viewState({ trip: late, spot: { km: 0, updatedAt: now - 60000, movedAt: now - 60000, board: "longwait", offKm: 3 }, now });
  assert.ok(ride.roads.includes("Taking a different route than planned"));
  assert.ok(ride.roads.some((l) => l.startsWith("Long wait at the boarding point (239 min)")));
});

test("a stay in the destination area without a tap is not 'Arrived'", () => {
  setLanguage("en");
  const end = endSentence({ revoked: true, end: "detected", endAt: 5 }, trip, "Naveen", trip.to);
  assert.equal(end.arrived, false);
  assert.match(end.sentence, /ended by itself/);
});

test("stop context lines; a toll plaza wait is not given as the delay", () => {
  setLanguage("en");
  assert.deepEqual(roadLines({ stopKind: "fuel", stopName: "HP" }), ["Stopped at a fuel station: HP"]);
  assert.equal(delayReason({ stillMin: 14, stopsMin: 0, paceKmh: null, plannedKmh: 60, stopKind: "toll" }), null);
  assert.match(delayReason({ stillMin: 14, stopsMin: 0, paceKmh: null, plannedKmh: 60, stopKind: "fuel" }), /^Stopped for 14/);
});

test("a check-in reply shows as a status with its age (app 1.4.1 quick replies)", async () => {
  const { repliedLine } = await import("../hushmile-viewer.js");
  setLanguage("en");
  const now = 1_700_000_000_000;
  assert.equal(repliedLine({ checkin: "break", repliedAt: now - 2 * 60000 }, now), "Taking a break, replied 2 min ago");
  assert.equal(repliedLine({ checkin: "traffic", repliedAt: now - 10000 }, now), "Stuck in traffic, replied just now");
  assert.equal(repliedLine({ checkin: "ok", repliedAt: now - 5 * 60000 }, now), "All fine, replied 5 min ago");
  assert.equal(repliedLine({ checkin: "help", repliedAt: now }, now), null);
  assert.equal(repliedLine({ checkin: "break" }, now), null);
  assert.deepEqual(roadLines({ checkin: "break", repliedAt: now - 60000 }, null, now), ["Taking a break, replied 1 min ago"]);
  setLanguage("hi");
  assert.equal(repliedLine({ checkin: "break", repliedAt: now - 3 * 60000 }, now), "थोड़ा ब्रेक ले रहे हैं, जवाब 3 मिनट पहले");
  setLanguage("en");
});

test("app 1.1.2: an arrival reads Reached destination on the page at once", async () => {
  const { viewState } = await import("../hushmile-viewer.js");
  const trip = { name: "Naveen", to: "Vijayawada", totalKm: 270, points: [[17.38, 78.48], [16.51, 80.64]] };
  const s = viewState({ trip, spot: { km: 270, updatedAt: Date.now(), interrupt: "closed", end: "arrived", endAt: Date.now() }, now: Date.now() });
  assert.equal(s.arrived, true);
  assert.equal(s.tone, "calm");
  const ended = viewState({ trip, spot: { km: 100, updatedAt: Date.now(), interrupt: "closed", end: "ended", endAt: Date.now() }, now: Date.now() });
  assert.notEqual(ended.arrived, true, "an early end is never shown as reached");
  const { STRINGS } = await import("../i18n.js");
  for (const l of ["en", "te", "hi", "ta", "kn"]) assert.ok(STRINGS[l].webReachedDest().length > 3, l);
  assert.equal(STRINGS.en.webReachedDest(), "Reached destination");
});

// App 1.1.2 auto-end at the destination pin: "Reached destination", arrived.
// An early end stays neutral ("Journey ended"), never "reached".
test("auto end at the destination reads as reached; early end is neutral", () => {
  setLanguage("en");
  const r = endSentence({ end: "auto", endAt: Date.UTC(2026, 11, 7, 8, 40), arrived: true }, null, "Ravi", "MGBS");
  assert.equal(r.arrived, true);
  assert.match(r.sentence, /reached MGBS/);
  assert.match(r.sentence, /ended by itself/);
  const e = endSentence({ end: "ended", endAt: Date.UTC(2026, 11, 7, 8, 40) }, null, "Ravi", "MGBS");
  assert.equal(e.arrived, false);
  assert.doesNotMatch(e.sentence, /reached/i);
});

test("a 30-day tour reads day 22 of 30 (no 15-day cap)", () => {
  setLanguage("en");
  const line = viewer.multiDayLine({ days: 30, day: 22 }, Date.now());
  assert.match(line, /22/);
  assert.match(line, /30/);
});
