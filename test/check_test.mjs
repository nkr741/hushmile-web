// node --test test/  (Hushmile 1.1.3 public check pages)
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { CHECK_LANGS, CHECK_STRINGS } from "../check-i18n.js";
import { cabVerdict, cabView, checkSignature, invoiceView, metres, pickLang, post, route, rupees, rupeesPlain } from "../check.js";
import { checkHash, readKeys, rememberKey, PASS_KEYS } from "../passkeys.js";
import { webcrypto } from "node:crypto";

const HEX = "0123456789abcdef0123456789abcdef";
const ID = "AbCdEfGhIjKlMnOpQrSt_-";
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

test("links open the right check, anything else is refused", () => {
  assert.deepEqual(route(`#i${ID}`), { kind: "invoice", id: ID });
  assert.deepEqual(route(`#c${ID}`), { kind: "cab", sticker: ID });
  assert.deepEqual(route(`#k${HEX}.${ID}`), { kind: "checkin", tour: HEX, code: ID });
  assert.deepEqual(route(`#q${ID}ab`), { kind: "quote", key: `${ID}ab` });
  assert.deepEqual(route(`#r${HEX}`), { kind: "rate", key: HEX });
  for (const bad of ["", "#", `#i${ID}x`, `#c${ID.slice(1)}`, `#k${HEX}`, `#r${HEX.toUpperCase()}`, `#d${HEX}`, "#AB23-CD45", `#i${ID}<script>`]) assert.equal(route(bad), null, bad);
  assert.equal(checkHash(`#i${ID}`), `i${ID}`);
  assert.equal(checkHash(`d${HEX}`), "");
  assert.equal(checkHash("AB23CD45"), "");
});

test("distance matches the server's haversine and the verdict rules", () => {
  assert.ok(Math.abs(metres(12.9716, 77.5946, 12.9716, 77.5946)) < 1e-6);
  const m = metres(12.9716, 77.5946, 12.9741, 77.5946); // ~278 m north
  assert.ok(m > 270 && m < 285, String(m));
  assert.equal(cabVerdict("check_distance", m, true), "green");
  assert.equal(cabVerdict("check_distance", 301, true), "red");
  assert.equal(cabVerdict("check_distance", 0, false), "amber");
  assert.equal(cabVerdict("red", 0, true), "red");
  assert.equal(cabVerdict("amber", 0, true), "amber");
  assert.equal(cabVerdict("registered", 0, true), "none");
  assert.equal(cabVerdict("unknown", 0, true), "none");
});

test("passenger keys: valid only, newest first, at most five, no duplicates", () => {
  const s = memory();
  assert.deepEqual(readKeys(s), []);
  rememberKey(s, "not-a-key");
  assert.deepEqual(readKeys(s), []);
  const keys = [...Array(7)].map((_, i) => HEX.slice(0, 31) + i.toString(16));
  for (const k of keys) rememberKey(s, k);
  assert.deepEqual(readKeys(s), keys.slice(2).reverse());
  rememberKey(s, keys[4]);
  assert.equal(readKeys(s)[0], keys[4]);
  assert.equal(readKeys(s).length, 5);
  s.setItem(PASS_KEYS, "{broken");
  assert.deepEqual(readKeys(s), []);
});

test("money: invoices in paise, quotes in rupees, Indian grouping", () => {
  assert.equal(rupees(12345600), "₹1,23,456");
  assert.equal(rupees(12345), "₹123.45");
  assert.equal(rupeesPlain(2500.5), "₹2,500.50");
});

test("every language has every string with the same kind and placeholders", () => {
  const en = CHECK_STRINGS.en;
  const sample = { agency: "A", number: "N", day: "D", list: "L", payable: "P", claimed: "C", total: "T", rate: 5, ref: "R", start: "S", end: "E", km: 3, src: "o", plate: "KA01", booked: "B", driver: "Ravi", metres: 400, time: "10:00", name: "Asha", back: 2, place: "Mysuru", from: "X", to: "Y", days: 2, pax: 3, v: 2, tax: "₹1", n: 4 };
  for (const l of CHECK_LANGS) {
    const s = CHECK_STRINGS[l];
    assert.deepEqual(Object.keys(s).sort(), Object.keys(en).sort(), l);
    for (const [k, v] of Object.entries(en)) {
      assert.equal(typeof s[k], typeof v, `${l}.${k}`);
      if (typeof v === "function") {
        const out = s[k](sample);
        assert.ok(out && !out.includes("undefined"), `${l}.${k}: ${out}`);
      } else if (typeof v === "object") assert.deepEqual(Object.keys(s[k]).sort(), Object.keys(v).sort(), `${l}.${k}`);
      else assert.ok(s[k].length > 0, `${l}.${k}`);
    }
    const all = JSON.stringify(Object.values(s).map((v) => (typeof v === "function" ? v(sample) : typeof v === "object" ? Object.values(v).map((x) => (typeof x === "function" ? x(sample) : x)) : v)));
    assert.doesNotMatch(all, /\b[Ll]ive\b|real-time/, l);
    if (l !== "en") {
      // Indic text in its own script (the agreed loanwords only).
      const latin = all.replace(/WhatsApp|PDF|QR|UPI|SMS|GPS|GSTIN|GST|SAC|Hushmile|KA01|Ravi|Asha|Mysuru|\b[A-Z]\b|o\b|km/g, "").match(/[A-Za-z]{3,}/g) || [];
      assert.deepEqual(latin, [], `${l}: ${latin.join(",")}`);
    }
  }
});

test("invoice states read correctly in every language", () => {
  for (const l of CHECK_LANGS) {
    const t = CHECK_STRINGS[l];
    assert.equal(invoiceView(t, { state: "matches", name: "A", number: "N", day: "D" }).tone, "good");
    assert.equal(invoiceView(t, { state: "corrected", creditNotes: [{ number: "CN-1", day: "d", amount: 100 }], payable: 900 }).tone, "warn");
    const amt = invoiceView(t, { state: "does_not_match", reason: "amount", claimed: 50000, total: 40000 });
    assert.equal(amt.tone, "bad");
    assert.match(amt.body, /₹500/);
    assert.equal(invoiceView(t, { state: "does_not_match", reason: "changed" }).body, t.invChanged);
    assert.equal(invoiceView(t, { state: "does_not_match", reason: "missing" }).body, t.invMissing);
    assert.equal(invoiceView(t, { state: "cancelled" }).tone, "quiet");
    assert.equal(invoiceView(t, { state: "broken" }).tone, "bad");
    assert.equal(invoiceView(t, { state: "unknown" }).title, t.invUnknown);
  }
});

test("cab states: red screens alarm, green only within the distance", () => {
  for (const l of CHECK_LANGS) {
    const t = CHECK_STRINGS[l];
    assert.equal(cabView(t, { state: "unknown" }, "none", 0).alarm, true);
    assert.equal(cabView(t, { state: "registered", plate: "KA01", agency: "A" }, "none", 0).tone, "quiet");
    assert.equal(cabView(t, { state: "red", plate: "KA01", booked: ["KA02"] }, "red", 0).alarm, true);
    assert.equal(cabView(t, { state: "amber", plate: "KA01", driver: "Ravi" }, "amber", 0).tone, "warn");
    assert.equal(cabView(t, { state: "check_distance", plate: "KA01", driver: "Ravi", ref: "R" }, "green", 20).tone, "good");
    const far = cabView(t, { state: "check_distance", plate: "KA01" }, "red", 1234.4);
    assert.equal(far.alarm, true);
    assert.match(far.body, /1234/);
    assert.equal(cabView(t, { state: "check_distance", plate: "KA01" }, "amber", 0).tone, "warn");
  }
});

test("language: saved choice, then the browser's, then English", () => {
  assert.equal(pickLang("te", ["hi-IN"]), "te");
  assert.equal(pickLang(null, ["fr-FR", "kn-IN"]), "kn");
  assert.equal(pickLang("xx", ["fr"]), "en");
});

test("post: JSON body to the API, offline is status 0", async () => {
  let seen;
  const ok = await post("/quote/read", { key: "k" }, async (url, init) => { seen = { url, init }; return { status: 200, json: async () => ({ state: "open" }) }; });
  assert.equal(seen.url, "https://api.hushmile.com/v1/quote/read");
  assert.equal(seen.init.method, "POST");
  assert.deepEqual(JSON.parse(seen.init.body), { key: "k" });
  assert.deepEqual(ok, { status: 200, body: { state: "open" } });
  assert.deepEqual(await post("/x", {}, async () => { throw new Error("offline"); }), { status: 0, body: {} });
});

test("the invoice signature is checked in the browser (Ed25519)", async () => {
  if (!globalThis.crypto) globalThis.crypto = webcrypto;
  let pair;
  try { pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]); } catch { return; }
  const record = new TextEncoder().encode('{"v":1,"number":"INV-1","total":100}');
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, record));
  const key = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const b = (u) => Buffer.from(u).toString("base64");
  assert.equal(await checkSignature({ key: b(key), record: b(record), sig: b(sig) }), true);
  const changed = new TextEncoder().encode('{"v":1,"number":"INV-1","total":900}');
  assert.equal(await checkSignature({ key: b(key), record: b(changed), sig: b(sig) }), false);
  assert.equal(await checkSignature({}), null);
});

test("check.html: strict policy, no third parties, loads only our scripts", () => {
  const page = readFileSync(new URL("../check.html", import.meta.url), "utf8");
  assert.match(page, /Content-Security-Policy[^>]*default-src 'none'/);
  assert.match(page, /connect-src https:\/\/api\.hushmile\.com;/);
  assert.match(page, /name="referrer" content="no-referrer"/);
  for (const m of page.matchAll(/src="([^"]+)"/g)) assert.ok(m[1].startsWith("./"), m[1]);
  assert.doesNotMatch(page.replace(/aria-live/g, ""), /\b[Ll]ive\b/);
});

test("journey page sends check links to check.html and offers rating after drop-off", () => {
  const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(app, /checkHash\(input\)/);
  assert.match(app, /rememberKey\(localStorage, dropKey\)/);
  assert.match(app, /check\.html#r\$\{dropKey/);
  const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(index, /id="drop-rate"/);
});
