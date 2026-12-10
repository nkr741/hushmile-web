// node --test web-viewer/test/
// API 1.6.3: the passenger's watch page shows the documents the office shared,
// pickup progress and the vehicle's cover photo. Titles and counts only.
import assert from "node:assert/strict";
import test from "node:test";
import { DROP_FILE_API, openDropFile, photoKey, readDrop, setLanguage, tripCard, tripExtras } from "../hushmile-viewer.js";

const KEY = "0123456789abcdef0123456789abcdef";
const FILE = "f8173e56b556dbfd23fa04cd571d27e5";
const LINK = "https://api.hushmile.com/v1/blob?k=abc&e=1&m=f&s=00";
// The real answer shape of POST /v1/drop/view (server/api/b139_test.go).
const VIEW = {
  state: "open", code: "4821", vehicle: "TS09 AB 1234",
  files: [{ id: FILE, title: "Train tickets", kind: "ticket", mime: "application/pdf", size: 28788, at: 1800000000000 }],
  pickups: { total: 3, done: 1 },
  vehiclePhoto: { url: "https://api.hushmile.com/v1/blob?k=v&e=1&m=j&s=11", width: 1280, height: 960, expiresIn: 300 },
};

test("the drop view carries documents, pickups and the photo", async () => {
  const got = await readDrop(KEY, async () => ({ ok: true, json: async () => VIEW }));
  assert.equal(got.code, "4821");
  assert.deepEqual(got.files, [{ id: FILE, title: "Train tickets", kind: "ticket", pdf: true, size: 28788 }]);
  assert.deepEqual(got.pickups, { total: 3, done: 1 });
  assert.equal(got.photo.url, VIEW.vehiclePhoto.url);
});

test("only well-formed fields pass; a photo from another host is dropped", () => {
  assert.deepEqual(tripExtras({ files: [{ id: "x", title: "a" }, { id: FILE, title: " " }], pickups: { total: 1, done: 0 }, vehiclePhoto: { url: "https://evil.example/x.jpg" } }), {});
  assert.deepEqual(tripExtras({ pickups: { total: 2, done: 3 } }), {});
  assert.equal(tripExtras({ files: [{ id: FILE, title: "x".repeat(200), kind: "weird" }] }).files[0].kind, "other");
});

test("the card in five languages, and hidden when nothing is shared", () => {
  setLanguage("en");
  const card = tripCard({ state: "open", ...tripExtras(VIEW) });
  assert.equal(card.pickups, "1 of 3 pickups done");
  assert.equal(card.filesTitle, "Travel documents");
  assert.equal(card.files[0].title, "Train tickets");
  assert.equal(card.photo.alt, "Photo of your vehicle");
  assert.equal(card.photo.title, "Your vehicle");
  assert.equal(tripCard({ state: "open", code: "1234" }), null);
  for (const l of ["hi", "te", "ta", "kn"]) {
    setLanguage(l);
    const c = tripCard({ state: "open", ...tripExtras(VIEW) });
    assert.ok(c.pickups.includes("1") && c.pickups.includes("3") && !c.pickups.includes("pickups done"), l);
    assert.notEqual(c.filesTitle, "Travel documents", l);
    assert.ok(c.photo.title && c.photo.title !== "Your vehicle", l);
  }
  setLanguage("en");
});

test("a document opens by a short link asked for in a POST body", async () => {
  const calls = [];
  const fake = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, json: async () => ({ url: LINK, mime: "application/pdf", title: "Train tickets", expiresIn: 300 }) };
  };
  assert.equal(await openDropFile(KEY, FILE, fake), LINK);
  assert.equal(calls[0].url, DROP_FILE_API);
  assert.equal(calls[0].init.method, "POST");
  assert.deepEqual(JSON.parse(calls[0].init.body), { key: KEY, file: FILE });
  assert.ok(!calls[0].url.includes(KEY));
  assert.equal(await openDropFile("bad", FILE, fake), null);
  assert.equal(await openDropFile(KEY, FILE, async () => ({ ok: false })), null);
  assert.equal(await openDropFile(KEY, FILE, async () => ({ ok: true, json: async () => ({ url: "https://evil.example" }) })), null);
});

test("after the drop-off the card keeps documents and photo but not pickup progress", () => {
  setLanguage("en");
  for (const state of ["verified", "closed"]) {
    const c = tripCard({ state, ...tripExtras(VIEW) });
    assert.equal(c.pickups, "", state);
    assert.equal(c.files.length, 1, state);
    assert.ok(c.photo, state);
  }
});

test("a re-signed link to the same photo is the same photo", () => {
  assert.equal(photoKey("https://api.hushmile.com/v1/blob?k=v&e=1&m=j&s=11"), photoKey("https://api.hushmile.com/v1/blob?k=v&e=2&m=j&s=22"));
  assert.notEqual(photoKey("https://api.hushmile.com/v1/blob?k=v&e=1&m=j&s=11"), photoKey("https://api.hushmile.com/v1/blob?k=w&e=1&m=j&s=11"));
  assert.equal(photoKey(null), "");
});

test("the privacy policy says what the trip card shows and for how long", async () => {
  const { readFileSync } = await import("node:fs");
  const page = readFileSync(new URL("../privacy.html", import.meta.url), "utf8");
  const li = page.match(/<li id="trip-documents">([\s\S]*?)<\/li>/);
  assert.ok(li, "privacy section for travel documents and vehicle photos");
  for (const must of ["2 days after it ends", "a few minutes", "never opens the camera", "removes the location", "off unless it does", "no driver or passenger names or phone numbers"]) assert.ok(li[1].includes(must), must);
  assert.ok(!/\blive\b|real[- ]?time/i.test(li[1]));
});
