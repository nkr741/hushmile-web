// node --test web-viewer/test/  (1.1.3+138: stop swap and the whole-tour passenger check, guide side)
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLanguage, LANGUAGES } from "../hushmile-viewer.js";
import { crossHeadline, crossWhy, swapWords } from "../tour.js";

test("whole-tour count says the exact line", () => {
  setLanguage("en");
  assert.equal(crossHeadline({ expected: 34, confirmed: 33, open: 1 }), "34 expected. 33 confirmed. One still needs checking before departure.");
  assert.equal(crossHeadline({ expected: 34, confirmed: 31, open: 3 }), "34 expected. 31 confirmed. 3 still need checking before departure.");
  assert.equal(crossHeadline({ expected: 34, confirmed: 34, open: 0 }), "All 34 confirmed. Ready to depart.");
});

test("why a person still needs checking, with vehicle numbers and never a phone", () => {
  setLanguage("en");
  assert.equal(crossWhy({ why: "on_two_lists", vehicle: "KA01AB1234", also: ["KA02CD5678"] }), "On two vehicle lists (KA01AB1234, KA02CD5678)");
  assert.equal(crossWhy({ why: "moved", vehicle: "KA02", movedFrom: "KA01" }), "Moved from KA01. Tick them on KA02.");
  assert.equal(crossWhy({ why: "not_ticked", vehicle: "KA01" }), "Not ticked yet on KA01");
  assert.equal(crossWhy({ why: "no_check_yet", vehicle: "KA03" }), "No headcount started on KA03");
});

test("a stop change answer: saved says same price and window; refusals say why", () => {
  setLanguage("en");
  assert.match(swapWords({ ok: true, status: 200, body: { saved: true } }), /^Same price, same drop-off window\./);
  assert.match(swapWords({ ok: false, status: 409, body: { error: "swap_not_fit", check: { whyNot: [{ code: "late_arrival", lateMin: 25 }] } } }), /25 min late/);
  assert.match(swapWords({ ok: false, status: 409, body: { check: { whyNot: [{ code: "next_booking", shortMin: 40 }] } } }), /40 min short/);
  assert.match(swapWords({ ok: false, status: 409, body: { check: { whyNot: [{ code: "no_pin" }] } } }), /cannot be checked/);
});

test("guide-side strings exist in every language and are translated", () => {
  for (const lang of LANGUAGES.map((l) => l.code || l)) {
    setLanguage(lang);
    const line = crossHeadline({ expected: 34, confirmed: 33, open: 1 });
    assert.ok(line.includes("34") && line.includes("33"), `${lang} ${line}`);
    if (lang !== "en") assert.notEqual(line, "34 expected. 33 confirmed. One still needs checking before departure.", lang);
  }
});

test("no live/real-time wording and no camera in the new guide cards", () => {
  const src = readFileSync(new URL("../tour.js", import.meta.url), "utf8");
  assert.ok(!/real-?time|\blive\b/i.test(src.slice(src.indexOf("crossCard"))));
  assert.ok(!/getUserMedia|capture=/.test(src));
});
