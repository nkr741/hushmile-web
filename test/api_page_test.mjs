import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../api.html", import.meta.url), "utf8");

test("api page: booking key reference, no live tracking or speed, every language", () => {
  for (const want of ["X-Hushmile-Desk-Key", "POST /desk/bookings", "GET /desk/bookings", "/desk/import/preview", "401", "409"]) assert.ok(html.includes(want), want);
  assert.ok(!/live tracking|\bspeed\b/i.test(html));
  for (const lang of ["hi", "te", "ta", "kn"]) assert.ok(html.includes(`${lang}: { title:`), lang);
  assert.ok(html.includes("form-action 'none'"));
});
