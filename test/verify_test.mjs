// The app's "Share verified trip" link (verify.html#<proof>) must open a real check.
import test from "node:test";
import assert from "node:assert/strict";
import { proofTarget } from "../verify.js";
import { route, proofFacts } from "../check.js";
import { CHECK_STRINGS, CHECK_LANGS } from "../check-i18n.js";

const sig = "A".repeat(86);
const token = `eyJ2IjoxLCJ0cmlwIjoiYWJjIn0.${sig}`;

test("verify.html moves a proof to the check page, keeping it behind the #", () => {
  assert.equal(proofTarget(`#${token}`), `check.html#p${token}`);
  assert.equal(proofTarget("#nope"), "check.html");
  assert.equal(proofTarget(""), "check.html");
});

test("check.html routes #p<proof> to the verified-trip check", () => {
  assert.deepEqual(route(`#p${token}`), { kind: "proof", token });
  assert.equal(route("#p../x"), null);
});

test("every language has the verified-trip strings", () => {
  for (const l of CHECK_LANGS) {
    for (const k of ["prTitle", "prValid", "prValidBody", "prInvalid", "prInvalidBody", "prTry", "prDropYes", "prDropNo", "prPrivacy"]) assert.ok(CHECK_STRINGS[l][k], `${l}.${k}`);
  }
});

test("a verified trip shows only what the record holds", () => {
  const t = CHECK_STRINGS.en;
  const rows = proofFacts(t, { company: "RR Travels", vehicle: "AP09AB1234", from: "Hyderabad", to: "Tirupati", started: 1765600000000, arrived: 1765630000000, km: 562.4, kmSource: "road", dropChecked: true, issued: 1765640000000 });
  const map = Object.fromEntries(rows);
  assert.equal(map[t.prCompany], "RR Travels");
  assert.equal(map[t.prRoute], "Hyderabad → Tirupati");
  assert.equal(map[t.prKm], "562.4 km by road");
  assert.equal(map[t.prDrop], t.prDropYes);
  assert.equal(map[t.prDriver], undefined);
});
