// node --test test/*.mjs
// 13 Dec 2026: app.js runs on the start page with a small stand-in for the
// browser: the footer is painted, no agency name or office button shows, and
// the footer follows the language picker.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { sealFor, topicFor } from "../hushmile-viewer.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function fakeDom() {
  const ids = [...html.matchAll(/id="([\w-]+)"/g)].map((m) => m[1]);
  const hiddenAtStart = new Set([...html.matchAll(/id="([\w-]+)"[^>]*\shidden/g)].map((m) => m[1]));
  const make = () => {
    const classes = new Set();
    return {
      children: [], listeners: {}, hidden: false, disabled: false, value: "", attrs: {}, style: { setProperty() {} }, _text: "", href: "",
      classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c), add: (c) => classes.add(c), remove: (...cs) => cs.forEach((c) => classes.delete(c)) },
      get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); },
      set textContent(v) { this._text = String(v); this.children = []; },
      append(...kids) { this.children.push(...kids); },
      replaceChildren(...kids) { this.children = kids; this._text = ""; },
      addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
      setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; },
      querySelector: () => make(), querySelectorAll: () => [], focus() {},
    };
  };
  const byId = Object.fromEntries(ids.map((id) => { const el = make(); el.hidden = hiddenAtStart.has(id); return [id, el]; }));
  byId["get-app"].href = "https://play.google.com/store/apps/details?id=app.hushmile.journey";
  const document = { documentElement: {}, body: make(), title: "", hidden: false, getElementById: (id) => byId[id] || null, createElement: () => make(), addEventListener() {}, querySelector: () => null, head: make() };
  return { document, byId };
}

function browser({ hash, fetch, nav }) {
  const { document, byId } = fakeDom();
  const store = new Map([["hushmile-lang", "en"]]);
  Object.assign(globalThis, {
    document,
    location: { hash, replace() {} },
    history: { replaceState() {} },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    fetch,
    addEventListener() {},
    // The page's minute poll would keep the test running.
    setInterval: () => 0,
    clearInterval: () => {},
  });
  Object.defineProperty(globalThis, "navigator", { value: { languages: ["en"], language: "en", ...nav }, configurable: true, writable: true });
  return byId;
}

test("start page: footer without an agency, no agency name, no office button; follows the language", async () => {
  const byId = browser({ hash: "", fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }) });
  await import("../app.js?case=start");
  assert.equal(document.body.classList.contains("settling"), false); // the code form never waits
  assert.equal(byId["sent-by-text"].textContent, "Sent with Hushmile. ");
  assert.equal(byId["get-app"].textContent, "Share your own trips free.");
  assert.equal(byId["get-app"].href, "https://play.google.com/store/apps/details?id=app.hushmile.journey");
  assert.equal(byId["booked-with"].hidden, true);
  assert.equal(byId["office-call"].hidden, true);
  assert.equal(byId.ending.hidden, true);
  assert.equal(byId["share-btn"].textContent, "Share");
  assert.equal(byId.privacy.textContent, "Privacy");
  byId.lang.value = "te";
  for (const fn of byId.lang.listeners.change) fn({});
  assert.equal(byId["sent-by-text"].textContent, "Hushmile ద్వారా పంపబడింది. ");
  assert.equal(byId["get-app"].textContent, "మీ ప్రయాణాలు కూడా ఉచితంగా షేర్ చేయండి.");
  assert.equal(byId["share-btn"].textContent, "షేర్ చేయండి");
});

const CODE = "AB23-CD45";
import crypto from "node:crypto";
import { linkKeyForPub as linkForPub, linkKeyText as textOfLink } from "../hushmile-viewer.js";
// The traveller's write key (lib/write_key.dart): with a link key only signed updates are read.
const WKEY = crypto.createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.alloc(32, 7)]), format: "der", type: "pkcs8" });
const WPUB = crypto.createPublicKey(WKEY).export({ format: "der", type: "spki" }).subarray(-32);
const KEY = await linkForPub(new Uint8Array(WPUB));
function signed(kind, obj) {
  const json = JSON.stringify(obj);
  const base = `${json.slice(0, -1)},"_pk":"${WPUB.toString("base64url")}","_sg":"${"A".repeat(86)}"}`;
  return `${base.slice(0, -88)}${crypto.sign(null, Buffer.from(`hushmile-sig-v1\n${kind}\n${base}`), WKEY).toString("base64url")}"}`;
}
const KEY_TEXT = textOfLink(KEY);

test("arrived journey: green stone with the time, Share copies plain words, office button, agency on top", async () => {
  const now = Date.now();
  const end = now - 5 * 60000;
  const trip = { name: "Ravi", to: "Vijayawada", poly: "_p~iF~ps|U_ulLnnqC", spd: 60, start: now - 3 * 3600000, stops: [["Hyderabad", 0, 0, 0], ["Vijayawada", 1, 1, 120]] };
  const spot = { km: 120, updatedAt: end, endAt: end, end: "arrived", revoked: true, ag: { n: "Sri Travels", ph: "+91 98450 12345", ref: "BK-77" } };
  const messages = {
    [await topicFor(CODE, "trip", KEY)]: [await sealFor(CODE, "trip", signed("trip", trip), KEY)],
    [await topicFor(CODE, "spot", KEY)]: [await sealFor(CODE, "spot", signed("spot", spot), KEY)],
  };
  const fetch = async (url) => {
    if (url === "https://api.hushmile.com/v1/family/pass") return { ok: true, status: 200, json: async () => ({ state: "active", expiresAt: now + 3600000, bookAgain: { agency: "Sri Travels", phone: "9845012345" } }) };
    const topic = new URL(url).pathname.split("/")[1];
    const body = (messages[topic] || []).map((m, i) => JSON.stringify({ event: "message", time: 10 + i, message: m })).join("\n");
    return { ok: true, status: 200, text: async () => body, json: async () => ({}) };
  };
  const copied = [];
  const byId = browser({ hash: `#${CODE}.${KEY_TEXT}.f0123456789abcdef0123456789abcdef`, fetch, nav: { clipboard: { writeText: async (t) => copied.push(t) } } });
  await import("../app.js?case=arrived");
  // The cards wait for each other while the link opens, then all show.
  assert.equal(document.body.classList.contains("settling"), true);
  assert.equal(document.body.classList.contains("fam"), true);
  for (let i = 0; i < 50 && (byId.ending.hidden || byId.again.hidden); i++) await new Promise((r) => setTimeout(r, 10));
  for (let i = 0; i < 50 && document.body.classList.contains("settling"); i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(document.body.classList.contains("settling"), false);
  assert.equal(document.body.classList.contains("fam"), false);
  const time = byId["ms-km"].textContent;
  assert.match(time, /^\d{1,2}:\d{2} (am|pm)$/);
  assert.equal(byId["ms-stone"].hidden, false);
  assert.equal(byId["ms-stone"].classList.contains("reached"), true);
  assert.equal(byId["ms-unit"].textContent, "Reached safe");
  assert.equal(byId["ms-stone"].attrs["aria-label"], `Reached safe · ${time}`);
  assert.equal(byId.band.textContent, "Reached destination");
  assert.equal(byId.ending.hidden, false);
  assert.equal(byId["booked-with"].textContent, "Booked with Sri Travels");
  assert.equal(byId["booked-with"].hidden, false);
  assert.equal(byId["office-call"].hidden, false);
  assert.equal(byId["office-call"].textContent, "Call the office");
  assert.equal(byId["office-call"].href, "tel:+919845012345");
  assert.equal(byId["sent-by-text"].textContent, "Sent with Hushmile by Sri Travels. ");
  // The agency box keeps the reference only; no call link inside it.
  assert.equal(byId.agency.textContent, "Booking reference BK-77");
  // Book again joins the status card: one ending, one "Reached" heading.
  assert.equal(byId.again.hidden, false);
  assert.equal(byId.status.classList.contains("joined"), true);
  assert.equal(byId.again.classList.contains("joined"), true);
  assert.equal(byId["again-title"].hidden, true);
  assert.equal(byId["again-btn"].textContent, "Book with Sri Travels again");
  for (const fn of byId["share-btn"].listeners.click) await fn({});
  assert.deepEqual(copied, [`Ravi reached Vijayawada safe at ${time}. Sent with Hushmile.`]);
  assert.equal(byId["share-note"].textContent, "Copied. Paste it in a message.");
  assert.equal(byId["share-note"].hidden, false);
});

test("a stopped link stays neutral: no green stone, no Share, book-again stands on its own", async () => {
  const fetch = async (url) => {
    if (url === "https://api.hushmile.com/v1/family/pass") return { ok: true, status: 200, json: async () => ({ state: "expired", expiresAt: Date.now() - 60000, bookAgain: { agency: "Sri Travels", phone: "9845012345" } }) };
    return { ok: true, status: 200, text: async () => "", json: async () => ({}) };
  };
  const byId = browser({ hash: `#${CODE}.${KEY_TEXT}.f0123456789abcdef0123456789abcdef`, fetch });
  await import("../app.js?case=stopped");
  for (let i = 0; i < 50 && byId.again.hidden; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(byId.again.hidden, false);
  assert.equal(byId["ms-stone"].classList.contains("reached"), false);
  assert.equal(byId.ending.hidden, true);
  assert.equal(byId.status.classList.contains("joined"), false);
  assert.equal(byId["again-title"].hidden, false);
  assert.equal(byId["office-call"].hidden, true);
  assert.equal(byId["booked-with"].textContent, "Booked with Sri Travels");
});
