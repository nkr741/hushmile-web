// Regression 9-10 Dec 2026: narrow-screen overflow, link contrast, touch size, keyboard scroll.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("privacy: every table scrolls inside a focusable region (no page overflow at 320px)", () => {
  const p = read("privacy.html");
  const tables = p.match(/<table>/g).length;
  const wrapped = p.match(/<div class="scroll" tabindex="0" role="region" aria-labelledby="[a-z-]+">\s*<table>/g) || [];
  assert.equal(wrapped.length, tables);
  assert.match(p, /aria-labelledby="retention"/);
});

test("privacy: long code values (URLs) wrap", () => {
  assert.match(read("privacy.html"), /code \{ overflow-wrap: anywhere; \}/);
});

test("check: footer links use a 4.5:1 link colour in light and dark", () => {
  const c = read("check.html");
  assert.match(c, /--link:#1f5ae0;/);
  assert.match(c, /--link:#8fb0ff;/);
  assert.match(c, /footer a \{ color: var\(--link\); \}/);
});

test("viewer: the language picker is a 44px touch target", () => {
  assert.match(read("index.html"), /select \{[^}]*min-height:44px/);
});

test("api: the example request scrolls from the keyboard", () => {
  assert.match(read("api.html"), /<pre tabindex="0" aria-label="Example request">/);
});

test("duty: a long one-word title (Tamil) wraps at 320px", () => {
  assert.match(read("duty.html"), /h1 \{ overflow-wrap: break-word;/);
});

test("check: status colours keep 4.5:1 on the dark card; the alarm card keeps white on red", () => {
  const c = read("check.html");
  assert.match(c, /--good:#4cc38a; --warn:#f0a43a; --bad:#ff8a7a;/);
  assert.match(c, /\.card\.alarm \{ background: #b42318; color: #fff;/);
});
