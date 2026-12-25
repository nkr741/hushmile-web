// API 1.6.6 (app build 141): SMS and email sign-in codes, staff password
// reset, SOS by SMS and route point thinning are described, in English and in
// each language's notes, and families never sign in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../privacy.html", import.meta.url), "utf8");

test("privacy: route points up to 30 days for trip records, thinning explained", () => {
  assert.match(page, /up to 30 days as the trip record/);
  assert.match(page, /id="route-thinning"/);
  assert.match(page, /nothing is kept longer than 30 days/);
});

test("privacy: SMS and email codes, reset, SOS by SMS and the processors", () => {
  assert.match(page, /id="sms-email-codes"/);
  assert.match(page, /id="sos-sms"/);
  assert.match(page, /Agency staff phone numbers entered for alerts are stored and used only for alert SMS/);
  assert.match(page, /<strong>MSG91<\/strong>/);
  assert.match(page, /<strong>Our email delivery provider<\/strong>/);
  assert.match(page, /Families and travellers never sign in/);
  assert.doesNotMatch(page, /\breal-time\b/i);
});

test("privacy: each language's notes carry the route point and sign-in message notes", () => {
  for (const [lang, word] of [["ta", "30 நாட்கள்"], ["kn", "30 ದಿನಗಳ"], ["te", "30 రోజుల"], ["hi", "30 दिन"]]) {
    const start = page.indexOf(`<details lang="${lang}">`);
    const block = page.slice(start, page.indexOf("</details>", start));
    assert.ok(block.includes(word), lang);
    assert.ok(block.includes("SMS"), lang);
  }
});
