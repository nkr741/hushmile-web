// A link Hushmile's own WhatsApp number sends to a family member (API 1.6.20,
// "https://watch.hushmile.com/j/#W<box id>") opens only in the Hushmile app.
// The web page must say so, not "that is not a code".
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { STRINGS } from "../i18n.js";
import { readInput } from "../hushmile-viewer.js";

const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");

test("#W box links are not codes", () => {
  assert.deepEqual(readInput("https://watch.hushmile.com/j/#W3q9Xk2LmPa7Rt5Vw1Yz0bQ"), { code: "", key: null, wa: "3q9Xk2LmPa7Rt5Vw1Yz0bQ" });
  assert.deepEqual(readInput("#W3q9Xk2LmPa7Rt5Vw1Yz0b_"), { code: "", key: null, wa: "3q9Xk2LmPa7Rt5Vw1Yz0b_" });
});

test("ordinary journey links still read as codes", () => {
  const r = readInput("https://watch.hushmile.com/j/#AB23-CD45.AAAAAAAAAAAAAAAAAAAAAA");
  assert.equal(r.code, "AB23-CD45");
  assert.ok(r.key);
  assert.equal(r.wa, undefined);
  assert.equal(readInput("#W3q9").wa, undefined, "a short W text is not a box id");
});

test("the page tells the family member the link opens in the Hushmile app, in every language", () => {
  for (const lang of ["en", "te", "hi", "ta", "kn"]) {
    const say = STRINGS[lang].webWaOnlyApp;
    assert.equal(typeof say, "function", `${lang} webWaOnlyApp missing`);
    assert.match(say(), /Hushmile/);
  }
  assert.match(app, /if \(!shown && wa\)[^]*?t\.webWaOnlyApp\(\)/);
});
