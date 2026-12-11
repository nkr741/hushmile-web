// Review of the story screens, item 7: one way of writing a vehicle number.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { plateText } from "../plate.js";

test("plateText writes every plate the one way", () => {
  for (const [a, b] of [["KA01AB1234", "KA01 AB 1234"], ["ts-9-ab-1234", "TS09 AB 1234"], ["TS09 AB 1234", "TS09 AB 1234"], ["22BH1234AA", "22 BH 1234 AA"], ["45 seater", "45 seater"], ["", ""]]) {
    assert.equal(plateText(a), b, a);
  }
});

test("no unspaced plate in any page or script text, and pages format plates", () => {
  const raw = /\b[A-Z]{2}\d{2}[A-Z]{1,3}\d{4}\b/;
  for (const f of readdirSync(new URL("../", import.meta.url)).filter((n) => /\.(html|js)$/.test(n))) {
    const s = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(s, raw, f);
  }
  const check = readFileSync(new URL("../check.js", import.meta.url), "utf8");
  assert.match(check, /const plate = plateText\(v\.plate\)/);
  const gaps = readFileSync(new URL("../gaps114.js", import.meta.url), "utf8");
  assert.match(gaps, /vehicle: plateText\(/);
});
