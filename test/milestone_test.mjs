// Milestone redesign (13 Dec 2026): the family page shows the km stone, the
// reach-by time and the road strip, in the same colours as the app.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { viewState, setLanguage, t, LANGUAGES } from "../hushmile-viewer.js";

const now = Date.UTC(2026, 11, 13, 6, 0);
const trip = { name: "Ravi", from: "Hyderabad", to: "Vijayawada", totalKm: 120, speedKmh: 60, start: now - 60 * 60000, points: [[17.38, 78.48], [16.51, 80.64]] };

test("on track: the stone gets km left, the trip length and a reach-by time", () => {
  const s = viewState({ trip, spot: { km: 60, updatedAt: now - 60000, movedAt: now - 60000 }, now });
  assert.equal(s.tone, "calm");
  assert.equal(s.totalKm, 120);
  assert.equal(s.kmLeft, 60);
  assert.equal(s.to, "Vijayawada");
  assert.equal(s.live, true);
  assert.ok(Math.abs(s.etaAt - (now - 60000 + 60 * 60000)) < 1000);
});

test("delayed is amber, as in the app", () => {
  const s = viewState({ trip: { ...trip, start: now - 75 * 60000 }, spot: { km: 60, updatedAt: now - 60000, movedAt: now - 60000 }, now });
  assert.equal(s.title, "Delayed");
  assert.equal(s.tone, "checkin");
});

test("every language has the stone's words", () => {
  for (const lang of LANGUAGES) {
    setLanguage(lang);
    assert.ok(t.msKm().length > 0, lang);
    assert.ok(t.msReachBy().length > 0, lang);
    assert.match(t.msKmDone({ km: "42" }), /42/, lang);
    assert.match(t.msKmLeftTo({ km: "42", place: "Guntur" }), /42.*Guntur|Guntur.*42/, lang);
  }
  setLanguage("en");
});

test("the hero has the stone, the reach-by time and the strip, and the font is self-hosted", () => {
  const s = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const id of ["ms-stone", "ms-km", "ms-reach-time", "ms-strip", "ms-dot"]) assert.match(s, new RegExp(`id="${id}"`));
  assert.match(s, /font-src 'self'/);
  assert.match(s, /url\("\.\/fonts\/BarlowCondensed-700\.ttf"\)/);
  assert.match(readFileSync(new URL("../fonts/OFL-BarlowCondensed.txt", import.meta.url), "utf8"), /SIL OPEN FONT LICENSE/i);
});
