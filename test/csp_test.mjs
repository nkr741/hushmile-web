import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

test("every top-level HTML page has a Content-Security-Policy", () => {
  const pages = readdirSync(root).filter((p) => p.endsWith(".html"));
  assert.ok(pages.length > 0);
  for (const page of pages) {
    const head = read(page).match(/<head[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? "";
    assert.match(head, /<meta\s+http-equiv="Content-Security-Policy"\s+content="[^"]+">/, page);
  }
});

test("agency invitation page shows the Hushmile logo", () => {
  const html = read("agency.html");
  assert.match(html, /<img[^>]+src="\.\/img\/logo-64\.png"/);
  assert.ok(existsSync(join(root, "img", "logo-64.png")));
});

test("404 page policy allows its redirect script by hash", () => {
  const html = read("404.html");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const hash = createHash("sha256").update(script).digest("base64");
  assert.ok(html.includes("'sha256-" + hash + "'"));
});
