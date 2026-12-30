import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import guide from "../partner-data.mjs";
import { matchTopic } from "../business.mjs";
test("five complete guides with the same safe demo", () => {
  assert.equal(Object.keys(guide.words).length,5);
  for (const t of Object.values(guide.words)) {
    assert.equal(t.title, "Agent Smile");
    for (const k of Object.keys(guide.words.en)) assert.ok(t[k]?.trim(), k);
    for (const k of guide.demo) assert.ok(t[k] && t[k + "Text"]);
  }
});
test("real product questions and unsupported requests", () => {
  for (const [q,k] of [
    ["My driver switched off his phone","phone"],["driver fuel proof","fuel"],["we have seven vehicles","fleet"],
    ["Who are you?","role"],["మీ పేరేంటి","role"],["మైలేజ్","fuel"],["फोन बंद","phone"],["வாகனம் மாற்ற","replace"],["ಲಾಭ","money"],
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
test("ROI uses whole fleet, includes losses and never divides by a zero fee",async()=>{
  const {projection}=await import("../business.mjs");
  const t=guide.words.en;
  assert.match(projection({spend:1500000,rate:3,fee:5000},t),/₹40000 · Annual after fees ₹480000\nROI 800.0%/);
  assert.match(projection({spend:50000,rate:1.5,fee:1000},t),/ROI -25.0%/);
  assert.doesNotMatch(projection({spend:1,rate:0,fee:0},t),/ROI|Infinity|NaN/);
});
