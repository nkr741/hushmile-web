import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STRINGS } from "../i18n.js";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const page = read("privacy.html");

test("verification separates operational records from family encryption and stop checks from pump searches", () => {
  const verify = page.slice(page.indexOf('<h3 id="verify">'), page.indexOf('<h3 id="autopilot">'));
  for (const term of ["Travel Desk", "Corporate Fleet", "screen locked", "precise coordinates",
    "two decimal places", "Overpass", "battery", "airplane mode", "powered-off", "cannot establish intent",
    "may skip", "signed yes or no", "service can read", "public signing keys"]) assert.ok(verify.includes(term), term);
  assert.match(page, /30 days from receipt or creation, except while the trip is active/);
  assert.match(page, /blocks settlement and closure until released/);
  assert.match(page, /human review and correction/);
  assert.doesNotMatch(page, /no tracking|Drivers and families still do not sign in|Not collected:[^\n]*financial data/);
});

test("individual viewer links lead to the policy without exposing the token", () => {
  const recipient = read("recipient.html");
  assert.match(recipient, /href="\.\/privacy\.html#recipient-links" referrerpolicy="no-referrer"/);
  for (const id of ["verify", "autopilot", "recipient-links", "delete-account"]) {
    assert.equal(page.split('id="' + id + '"').length, 2);
    assert.ok(page.includes('href="#' + id + '"'));
  }
  assert.match(page, /blocked checks and automatic refreshes/);
  assert.match(page, /Revocation blocks the next request/);
  assert.match(page, /cannot recall screenshots/);
  assert.match(page, /Never send a PIN/);
});

test("all viewer languages explain voluntary responses and link to privacy", () => {
  for (const [lang, t] of Object.entries(STRINGS)) {
    assert.ok(t.privacy() && t.vWitnessInfo(), lang);
    const block = lang === "en" ? page : page.split('<details lang="' + lang + '">')[1].split("</details>")[0];
    assert.ok(block.includes('href="#verify"') && block.includes('href="#delete-account"'), lang);
    if (lang !== "en") assert.ok(block.includes(t.vWitnessInfo()), lang);
  }
});
