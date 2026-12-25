import assert from "node:assert/strict";
import test from "node:test";
import { dayLabel, monthLabel, whenLabel } from "../company-money.js";
import { dayLabel as disputeDay, monthLabel as disputeMonth } from "../company-disputes.js";
import { clock } from "../company-live.js";
import { clockText, dayOfMs, dayText, monthText } from "../when114.js";

const LANGS = ["en", "hi", "te", "ta", "kn"];
// 11 Jan 2027, 10:20 IST
const AT = Date.UTC(2027, 0, 11, 4, 50);

test("money and disputes dates are day, short month, year in every language", () => {
  assert.equal(monthLabel("2027-01", "en").replace(/\u00A0/g, " "), "Jan 2027");
  assert.equal(dayLabel("2027-01-11", "en").replace(/\u00A0/g, " "), "11 Jan 2027");
  assert.doesNotMatch(monthLabel("2027-01", "en"), /January/);
  for (const lang of LANGS) {
    const day = dayLabel("2027-01-11", lang).replace(/\u00A0/g, " ");
    const month = monthLabel("2027-01", lang).replace(/\u00A0/g, " ");
    assert.match(day, /^11 .+ 2027$/, lang);
    assert.match(month, /^.+ 2027$/, lang);
    assert.equal(day, dayText("2027-01-11", lang).replace(/\u00A0/g, " "));
    assert.equal(disputeDay("2027-01-11", lang), dayLabel("2027-01-11", lang));
    assert.equal(disputeMonth("2027-01", lang), monthLabel("2027-01", lang));
    assert.equal(month, monthText("2027-01", lang).replace(/\u00A0/g, " "));
  }
  assert.match(dayLabel("2027-01-11", "te"), /^11\u00A0జన\u00A0 2027$|^11\u00A0జన\u00A02027$/);
});

test("money when, live clock and cab day use the shared clock in every language", () => {
  assert.equal(whenLabel(AT, "en").replace(/\u00A0/g, " "), "11 Jan 2027, 10:20 am");
  assert.equal(clock(AT, "en"), "10:20 am");
  assert.equal(clock(AT, "hi"), "10:20 am");
  assert.equal(clock(AT, "te"), "ఉదయం 10:20");
  assert.equal(clock(AT, "ta"), "காலை 10:20");
  assert.equal(clock(AT, "kn"), "ಬೆಳಿಗ್ಗೆ 10:20");
  for (const lang of LANGS) {
    assert.equal(clock(AT, lang), clockText(AT, lang));
    assert.doesNotMatch(clock(AT, lang), /AM|PM/);
    assert.equal(dayOfMs(AT, lang), dayLabel("2027-01-11", lang));
  }
});
