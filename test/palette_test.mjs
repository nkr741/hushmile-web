// Milestone redesign (13 Dec 2026): every page uses the app's colours (lib/tokens.dart),
// and every text colour keeps 4.5:1 on its page and card, light and dark.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../", import.meta.url);
const pages = readdirSync(dir).filter((f) => /\.(html|css)$/.test(f));
const read = (f) => readFileSync(new URL(f, dir), "utf8");

const lum = (hex) => {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const vars = (block) => Object.fromEntries([...block.matchAll(/--([a-z]+):(#[0-9a-f]{3,6})/gi)].map((m) => [m[1], m[2]]));

test("no page keeps the old blue palette", () => {
  for (const f of [...pages, "map-config.js", "map-view.js", "sign.js"]) {
    // The "H" logo tile keeps its own blue (Naveen, 13 Dec: don't change the logo).
    const s = read(f).toLowerCase().replace(/\.mark \{[^}]*\}/g, "");
    for (const old of ["#2d69fc", "#16181d", "#061018", "#b42318", "#0e7c66", "#8ab0ff", "#1f5ae0"]) assert.ok(!s.includes(old), `${f} still has ${old}`);
  }
});

test("text colours keep 4.5:1 on page and card, light and dark", () => {
  for (const f of pages) {
    const s = read(f);
    const light = s.match(/:root \{([^}]*)\}/);
    if (!light) continue;
    const dark = s.match(/prefers-color-scheme: dark\) \{ :root \{([^}]*)\}/);
    const L = vars(light[1]);
    const D = { ...L, ...(dark ? vars(dark[1]) : {}) };
    for (const [name, v] of [["light", L], ["dark", D]]) {
      for (const ink of ["fg", "muted", "link", "calm", "checkin", "help", "quiet", "ok", "warn", "good", "bad"]) {
        if (!v[ink]) continue;
        for (const ground of ["bg", "card"]) {
          if (!v[ground] || (name === "dark" && !dark)) continue;
          assert.ok(ratio(v[ink], v[ground]) >= 4.5, `${f} ${name}: --${ink} ${v[ink]} on --${ground} ${v[ground]} is ${ratio(v[ink], v[ground]).toFixed(2)}`);
        }
      }
    }
    if (L.blue) assert.ok(ratio("#ffffff", L.blue) >= 4.5, `${f}: white on --blue`);
  }
});

test("the family page uses the app's colours", () => {
  const s = read("index.html");
  assert.match(s, /--bg:#f4f7fb; --card:#ffffff; --fg:#10243a;/);
  assert.match(s, /--calm:#047655; --checkin:#965800; --help:#be2836;/);
  assert.match(read("map-config.js"), /route: "#087ff5", driven: "#047655"/);
});

test("the H logo tile keeps its original blue on every page that shows it", () => {
  for (const f of ["index.html", "check.html", "tour.html", "board.html", "page114.css"]) {
    assert.match(read(f), /\.mark \{[^}]*background:#2d69fc/, f);
  }
});
