// API 1.6.17: the "Reached Safe" trip replay on the family page and the
// check page (node --test test/).
import assert from "node:assert/strict";
import test from "node:test";
import { createHash, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { checkReplayFile, decodePolyline, readReplay, REPLAY_API, REPLAY_WORDS, replayError, replayFileCore, replayLines, routeSketch, rw, safeSvg, svgDataUrl } from "../replay1214.js";
import { readStory } from "../gaps114.js";
import { CHECK_STRINGS } from "../check-i18n.js";

const KEY = "0123456789abcdef0123456789abcdef";
const core = { v: 1, trip: "abc", started: 1, arrived: 2, km: 31.4, path: "_p~iF~ps|U_ulLnnqC_mqNvxq`@", t: [0, 60, 120], kmh: [40, -1], gaps: [{ i: 1, min: 9 }], stops: [], avgKmh: 41, maxKmh: 96, limit: 80, over: [{ i: 0, at: 1, kmh: 96 }] };
const raw = JSON.stringify(core);
const hash = createHash("sha256").update(raw).digest("hex");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><metadata id="hushmile-replay">${raw}</metadata><path d="M0 0L5 5"/></svg>`;

const answer = (status, body) => async (url, init) => {
  answer.last = { url, init };
  return { ok: status === 200, status, json: async () => body };
};

test("every replay word exists in all five languages", () => {
  const keys = Object.keys(REPLAY_WORDS.en).sort();
  for (const l of ["te", "hi", "ta", "kn"]) assert.deepEqual(Object.keys(REPLAY_WORDS[l]).sort(), keys, l);
  for (const l of ["en", "te", "hi", "ta", "kn"]) {
    for (const k of ["rpRoute", "rpAsk", "rpPick", "rpMatch", "rpNoMatch", "rpNotFile", "rpDrawn"]) assert.ok(CHECK_STRINGS[l][k], `${l} ${k}`);
  }
  assert.equal(rw("avg", { kmh: 41 }, "en"), "Average speed 41 km/h");
  assert.equal(rw("gap", { min: 9 }, "te"), "9 నిమిషాలు సిగ్నల్ లేదు (చుక్కల గీత)");
});

test("the family asks with the link key and the page's language", async () => {
  const fetchFn = answer(200, { replay: { core, speed: true, from: "Indiranagar", to: "Airport" }, svg });
  const got = await readReplay(KEY, "hi", fetchFn);
  assert.equal(answer.last.url, REPLAY_API);
  assert.deepEqual(JSON.parse(answer.last.init.body), { key: KEY, lang: "hi" });
  assert.equal(got.svg, svg);
  assert.deepEqual(replayLines(got.replay, "en"), ["31.4 km", "Average speed 41 km/h", "Top speed 96 km/h", "Times over 80 km/h: 1", "No signal for 9 min (dashed line)"]);
  assert.deepEqual(await readReplay("nope", "en", fetchFn), { error: "none" });
});

test("refusals read plainly", async () => {
  assert.deepEqual(await readReplay(KEY, "en", answer(410, { error: "off" })), { error: "off" });
  assert.deepEqual(await readReplay(KEY, "en", answer(409, { error: "not_open" })), { error: "not_open" });
  assert.deepEqual(await readReplay(KEY, "en", answer(409, { error: "no_replay" })), { error: "none" });
  assert.deepEqual(await readReplay(KEY, "en", answer(500, null)), { error: "failed" });
  assert.deepEqual(await readReplay(KEY, "en", async () => { throw new Error("offline"); }), { error: "failed" });
  assert.equal(replayError("not_open", "en"), "The trip replay shows after the arrival, for 7 days.");
});

test("no speed lines when the server leaves speed out", () => {
  assert.deepEqual(replayLines({ core, speed: false }, "en"), ["31.4 km", "No signal for 9 min (dashed line)"]);
  assert.deepEqual(replayLines({ core: { ...core, limit: 0, gaps: [] }, speed: true }, "en"), ["31.4 km", "Average speed 41 km/h", "Top speed 96 km/h"]);
});

test("only a plain, small SVG is shown, as an image", () => {
  assert.equal(safeSvg(svg), svg);
  assert.equal(safeSvg(svg.replace("<path", "<script>alert(1)</script><path")), null);
  assert.equal(safeSvg(svg.replace("<path", '<path onload="x()"')), null);
  assert.equal(safeSvg(svg.replace("<path", '<image href="https://x.example/a.png"/><path')), null);
  assert.equal(safeSvg(`<svg>${"x".repeat(21000)}</svg>`), null);
  assert.equal(safeSvg(42), null);
  assert.match(svgDataUrl(svg), /^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
});

test("the check page matches a saved file by its exact metadata, never its drawing", async () => {
  const subtle = webcrypto.subtle;
  assert.equal((await checkReplayFile(svg, hash, subtle)).state, "matches");
  assert.equal((await checkReplayFile(svg, hash.toUpperCase(), subtle)).state, "matches");
  const changed = svg.replace('"km":31.4', '"km":13.4');
  assert.equal((await checkReplayFile(changed, hash, subtle)).state, "no_match");
  // A new drawing with the same metadata still matches: the page redraws from the JSON.
  assert.equal((await checkReplayFile(svg.replace("M0 0L5 5", "M9 9L1 1"), hash, subtle)).state, "matches");
  assert.equal((await checkReplayFile("<svg></svg>", hash, subtle)).state, "not_file");
  assert.equal(replayFileCore(`<svg><metadata id="hushmile-replay">{bad</metadata></svg>`), null);
});

test("polyline and the redrawn route", () => {
  assert.deepEqual(decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@"), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
  const sk = routeSketch(core);
  assert.equal(sk.segs.length, 2);
  assert.equal(sk.segs[0][4], false);
  assert.equal(sk.segs[1][4], true, "the no-signal stretch is dashed");
  for (const [x1, y1, x2, y2] of sk.segs) for (const v of [x1, y1, x2, y2]) assert.ok(v >= 0 && v <= 600);
  assert.equal(routeSketch({ path: "" }), null);
});

test("the pass carries the replay flag; the page has the section", () => {
  assert.equal(readStory({ replay: true }).replay, true);
  assert.equal(readStory({}).replay, false);
  const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(page, /<section id="replay"[^>]*hidden>/);
  assert.match(page, /<img id="replay-img"/);
  const check = readFileSync(new URL("../check.js", import.meta.url), "utf8");
  assert.match(check, /replayCheck\(v\.route\)/);
  assert.match(check, /replayCheck\(res\.body\.summary\.route\)/);
});

test("audit: the replay button offers nothing to play when the trip came back without a picture", async () => {
  const { replayButton } = await import("../replay1214.js");
  const rp = { core: { km: 12 }, from: "A", to: "B" };
  assert.deepEqual(replayButton(null, false, "en"), { hidden: false, label: "See how the trip went" });
  assert.equal(replayButton(null, true, "en").hidden, true);
  assert.deepEqual(replayButton({ replay: rp, svg: "<svg></svg>" }, false, "en"), { hidden: false, label: "Play again" });
  assert.equal(replayButton({ replay: rp, svg: null }, false, "en").hidden, true);
  assert.deepEqual(replayButton({ error: "failed" }, false, "en"), { hidden: false, label: "Try again" });
  for (const e of ["off", "none", "not_open"]) assert.equal(replayButton({ error: e }, false, "en").hidden, true, e);
});
