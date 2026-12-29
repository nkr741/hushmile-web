import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import guide from "../partner-data.mjs";
import { matchTopic } from "../business.mjs";
test("five complete guides with the same safe demo", () => {
  assert.equal(Object.keys(guide.words).length,5);
  for (const t of Object.values(guide.words)) {
    for (const k of Object.keys(guide.words.en)) assert.ok(t[k]?.trim(), k);
    for (const k of guide.demo) assert.ok(t[k] && t[k + "Text"]);
  }
});
test("real product questions and unsupported requests", () => {
  for (const [q,k] of [
    ["My driver switched off his phone","phone"],["driver fuel proof","fuel"],["we have seven vehicles","fleet"],
    ["మైలేజ్","fuel"],["फोन बंद","phone"],["வாகனம் மாற்ற","replace"],["ಲಾಭ","money"],
    ["replace the vehicle","replace"],["How much does it cost?","price"],["unknown feature",""]
  ]) assert.equal(matchTopic(guide.terms,q),k,q);
});
test("only the isolated public guide calls the optional matcher", () => {
  const read = name => readFileSync(new URL("../"+name,import.meta.url),"utf8");
  assert.doesNotMatch(read("business.mjs"),/fetch\(|localStorage|innerHTML|location.hash/);
  assert.match(read("business-page.mjs"),/credentials:"omit"/);
  assert.match(read("privacy.html"),/id="business-partner"/);
  assert.match(read("agency.html"),/business.html/);
});
