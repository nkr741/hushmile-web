import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { LANGUAGES, setLanguage, mapData, staleMarker } from "../hushmile-viewer.js";
import { readPass, passLine } from "../gaps114.js";
import { STRINGS } from "../i18n.js";

const html = readFileSync(new URL("../recipient.html", import.meta.url), "utf8");

test("both maps follow the location reporting interval", () => {
  const now = Date.now(), spot = {lat:17,lng:78,updatedAt:now-480000};
  assert.ok(staleMarker(mapData(null,spot), now));
  assert.equal(staleMarker(mapData(null,{...spot,every:600}), now),false);
});
test("family links show either a missed start or the PIN evidence", async () => {
  const now = Date.now();
  const fetchPass = extra => readPass("a".repeat(32),async()=>({ok:true,status:200,json:async()=>({
    state:"active",expiresAt:now+120000,now,...extra
  })}));
  const missed = await fetchPass({startState:"not_confirmed",scheduledAt:now-1800000});
  const started = await fetchPass({startState:"driver_pin",confirmedAt:now-60000});
  for (const code of LANGUAGES) {
    setLanguage(code);
    assert.ok(passLine(missed,now).includes(STRINGS[code].opsLateStart({n:30})));
    assert.notEqual(passLine(started,now),passLine({...started,confirmedAt:0},now));
    assert.ok(STRINGS[code].foPassOff() && STRINGS[code].foPassEnded());
  }
});

test("recipient page logo and favicon assets exist in the repo", () => {
  assert.doesNotMatch(html, /favicon\.png/, "recipient.html points at an icon the site does not have");
  assert.match(html, /<link rel="icon" href="\.\/img\/logo-64\.png"/);
  assert.match(html, /<img src="\.\/img\/logo-64\.png"/);
  assert.match(html, /connect-src https:\/\/api\.hushmile\.com;/);
  assert.doesNotMatch(html, /connect-src [^"]*(?:ntfy\.sh|tiles\.openfreemap)/);
  for (const m of html.matchAll(/(?:src|href)="\.\/([^"#?]+)"/g)) {
    assert.ok(existsSync(new URL(`../${m[1]}`, import.meta.url)), `recipient.html → ${m[1]}`);
  }
});
