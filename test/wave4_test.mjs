// Wave 4 (app 1.1.2+132): passenger facts, driver change, timeline, share for.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { agencyCard, driverChangedLine, endSentence, setLanguage, shareUntilLine, timelineRows, viewState } from "../hushmile-viewer.js";
import { STRINGS } from "../i18n.js";

const T0 = new Date(2026, 11, 3, 9, 0).getTime();
const min = (n) => T0 + n * 60000;

test("agency card: name, reference, office call and the pickup pin", () => {
  setLanguage("en");
  assert.equal(agencyCard(null), null);
  assert.equal(agencyCard({ km: 1 }), null);
  assert.equal(agencyCard({ ag: { n: " ", ph: "x" } }), null);
  const c = agencyCard({ ag: { n: "Sri Travels", ph: "+91 98450 12345", ref: "BK-77", pu: { l: "Gate 2", lat: 12.9716, lng: 77.5946 } } });
  assert.equal(c.booked, "Booked with Sri Travels");
  assert.equal(c.ref, "Booking reference BK-77");
  assert.equal(c.call.href, "tel:+919845012345");
  assert.equal(c.pickup, "Pickup: Gate 2");
  assert.equal(c.map.href, "https://www.google.com/maps/search/?api=1&query=12.971600,77.594600");
  const bad = agencyCard({ ag: { n: "A", pu: { lat: 120, lng: 0 } } });
  assert.equal(bad.map, null);
  assert.equal(bad.pickup, "");
});

test("driver changed line, only with a time and a name", () => {
  setLanguage("en");
  assert.equal(driverChangedLine({ dc: { t: min(5) } }), "");
  assert.match(driverChangedLine({ dc: { t: min(5), d: "Ravi", v: "KA01AB1234" } }), /^Driver changed at .*: now Ravi · KA01AB1234$/);
});

test("family timeline in time order, help stands out, share end has its own line", () => {
  setLanguage("en");
  const spot = { km: 2, updatedAt: min(40), marks: [{ kind: "start", at: min(0) }, { kind: "stop", at: min(10), place: "Hosur" }, { kind: "go", at: min(15) }], itin: [{ p: "Mysuru", r: min(30) }], pk: min(2), dc: { t: min(20), d: "Ravi" }, repliedAt: min(25), checkin: "help", endAt: min(45), end: "share_time", revoked: true };
  const rows = timelineRows(spot, min(50));
  assert.deepEqual(rows.map((r) => r.at), [min(0), min(2), min(10), min(15), min(20), min(25), min(30), min(45)]);
  assert.ok(rows[2].text.endsWith("Stopped near Hosur"));
  assert.equal(rows.find((r) => r.alert).at, min(25));
  assert.ok(rows.at(-1).text.endsWith("Sharing ended"));
  assert.deepEqual(timelineRows(null), []);
  // The open update thread is never shown on the web page.
  assert.ok(!JSON.stringify(timelineRows({ ...spot, upd: [{ t: "hello" }] })).includes("hello"));
});

test("share for: until line while open, and the end sentence", () => {
  setLanguage("en");
  assert.match(shareUntilLine({ shareUntil: min(120) }, min(0)), /^Sharing until /);
  assert.equal(shareUntilLine({ shareUntil: min(-1) }, min(0)), "");
  assert.equal(shareUntilLine({ shareUntil: min(60), revoked: true }, min(0)), "");
  assert.match(endSentence({ end: "share_time", endAt: min(60), revoked: true }, null, "Asha", "Home").sentence, /^Sharing ended at .*, as Asha chose\.$/);
  assert.equal(endSentence({ end: "share_time", revoked: true }, null, "Asha", "Home").sentence, "Sharing ended at the chosen time. The last update stays.");
  const st = viewState({ trip: null, spot: { km: 1, updatedAt: min(0), shareUntil: min(90), ag: { n: "Sri Travels" } }, dead: null, now: min(1) });
  assert.match(st.shareUntil, /^Sharing until/);
  assert.equal(st.agency.booked, "Booked with Sri Travels");
});

test("wave 4 strings exist and differ from English in every language", () => {
  const keys = Object.keys(STRINGS.en).filter((k) => /^web(Ag|Tl|DriverChanged|Share)/.test(k));
  assert.ok(keys.length >= 24);
  for (const lang of ["hi", "te", "ta", "kn"]) {
    for (const k of keys) {
      assert.equal(typeof STRINGS[lang][k], "function", `${lang}.${k}`);
      if (k !== "webTlTitle") assert.notEqual(STRINGS[lang][k]({ agency: "A", ref: "R", place: "P", time: "T", driver: "D", vehicle: "V", what: "W", n: "1", name: "N" }), STRINGS.en[k]({ agency: "A", ref: "R", place: "P", time: "T", driver: "D", vehicle: "V", what: "W", n: "1", name: "N" }), `${lang}.${k}`);
    }
  }
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const id of ["agency", "dc", "share-until", "events"]) assert.ok(html.includes(`id="${id}"`), id);
});
