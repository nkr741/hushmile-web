// node --test test/  (Hushmile Phase 2 company portal: trip questions and budgets)
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { CM_STRINGS } from "../company-money-i18n.js";
import { CD_LANGS, CD_SHARED, CD_STRINGS } from "../company-disputes-i18n.js";
import { authOf, budgetView, contactView, companyPageLink, disputeBody, disputeView, failText, fmt, KINDS, lineView, mayUse, pickLang, post, roleWord, route, rupees, savedSession, signInError, slipLink, SESSION_STORE } from "../company-disputes.js";

const HEX = "0123456789abcdef0123456789abcdef";
const REF = "a1b2c3d4e5f60718293a4b5c";
const en = CD_STRINGS.en;
const html = readFileSync(new URL("../company-disputes.html", import.meta.url), "utf8");
const js = readFileSync(new URL("../company-disputes.js", import.meta.url), "utf8");

test("the company link or a person's sign-in opens the page", () => {
  assert.deepEqual(route(`#m${HEX}`), { key: HEX });
  assert.deepEqual(route(`m${HEX.toUpperCase()}`), { key: HEX });
  for (const bad of ["", "#", `#m${HEX}0`, `#c${HEX}`, `#m${HEX}<script>`]) assert.equal(route(bad), null, bad);
  assert.equal(SESSION_STORE, "hushmile-company-session", "one sign-in with the other company pages");
  const NOW = Date.UTC(2027, 0, 10);
  const a = { session: HEX, customer: "Acme", role: "finance", sees: ["slips", "invoices"], expiresAt: NOW + 3600e3 };
  assert.deepEqual(savedSession(JSON.stringify(a), NOW), a);
  assert.equal(savedSession(JSON.stringify({ ...a, expiresAt: NOW - 1 }), NOW), null);
  assert.equal(savedSession("{", NOW), null);
  assert.deepEqual(authOf({ key: HEX }), { key: HEX });
  assert.deepEqual(authOf(a), { session: HEX });
  assert.equal(companyPageLink({ key: HEX }), `./company.html#m${HEX}`);
  assert.equal(companyPageLink(a), "./company.html");
});

test("only roles that see duty slips or invoices use the page", () => {
  assert.ok(mayUse({ key: HEX }));
  assert.ok(mayUse({ session: HEX, sees: ["slips"] }), "transport");
  assert.ok(mayUse({ session: HEX, sees: ["invoices"] }), "finance");
  assert.ok(!mayUse({ session: HEX, sees: ["trips", "report"] }), "hr");
  assert.ok(!mayUse({ session: HEX, sees: [] }));
  assert.ok(!mayUse(null));
});

test("five languages, the same words, the sign-in words shared with the money page", () => {
  const keys = Object.keys(en).sort();
  for (const l of CD_LANGS) {
    assert.deepEqual(Object.keys(CD_STRINGS[l]).sort(), keys, l);
    for (const [k, v] of Object.entries(CD_STRINGS[l])) assert.ok(typeof v === "string" && v.trim(), `${l}.${k}`);
    for (const k of CD_SHARED) assert.equal(CD_STRINGS[l][k], CM_STRINGS[l][k], `${l}.${k}`);
    if (l !== "en") for (const k of ["title", "lead", "ask", "send", "kind_waiting", "st_kept", "budgetsTitle"]) assert.notEqual(CD_STRINGS[l][k], en[k], `${l}.${k} translated`);
    const holes = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
    for (const k of keys) assert.equal(holes(CD_STRINGS[l][k]), holes(en[k]), `${l}.${k} placeholders`);
    for (const r of ["admin", "transport", "finance", "link"]) assert.ok(roleWord(CD_STRINGS[l], r) !== r, `${l}.${r}`);
    for (const k of KINDS) assert.ok(CD_STRINGS[l][`kind_${k}`], `${l}.kind_${k}`);
  }
  assert.equal(pickLang("ta", []), "ta");
  assert.equal(pickLang(null, ["kn-IN"]), "kn");
  assert.equal(pickLang("xx", ["fr"]), "en");
});

test("a question: what is wrong, a short note, an amount only when given", () => {
  const auth = { key: HEX };
  assert.deepEqual(disputeBody(auth, REF, { kind: "waiting", note: "  Waited 10 min, not 40 ", amount: "" }), { key: HEX, ref: REF, kind: "waiting", note: "Waited 10 min, not 40" });
  assert.deepEqual(disputeBody({ session: HEX }, REF, { kind: "km", note: "Too many km", amount: "₹1,250" }), { session: HEX, ref: REF, kind: "km", note: "Too many km", amount: 1250 });
  assert.equal(disputeBody(auth, REF, { kind: "km", note: "x".repeat(400) }).note.length, 300);
  for (const bad of [{ kind: "fuel", note: "abc" }, { kind: "km", note: "ab" }, { kind: "km", note: "abcd", amount: "-5" }, { kind: "km", note: "abcd", amount: "lots" }]) assert.equal(disputeBody(auth, REF, bad), null, JSON.stringify(bad));
  assert.equal(disputeBody(auth, "booking-1", { kind: "km", note: "abcd" }), null, "only a trip reference");
});

test("trip lines: amounts only for the roles that see invoices", () => {
  const l = { ref: REF, day: "2026-12-04", from: "Hitech City", to: "Airport", vehicle: "Sedan", km: 32.4, waitMin: 15, fare: 1800, charges: 250, hasFare: true };
  const money = lineView(en, l, true);
  assert.equal(money.ref, REF);
  assert.match(money.head, /Hitech City/);
  assert.match(money.km, /32\.4/);
  assert.match(money.money, /₹1,800/);
  assert.match(money.money, /₹250/);
  assert.equal(lineView(en, l, false).money, "");
  assert.equal(lineView(en, { ...l, hasFare: false }, true).money, en.noFare);
  assert.equal(rupees(125000), "₹1,25,000");
});

test("questions show their state, the agency's answer and the slip's check link", () => {
  const d = { ref: REF, month: "2026-12", day: "2026-12-04", from: "A", to: "B", vehicle: "Sedan", kind: "waiting", note: "Waited less", claimed: 1500, billed: 1800, state: "accepted", answer: "Waiting fixed", corrected: 1600, check: "https://watch.hushmile.com/#bAbC123xyz_9", byRole: "finance" };
  const v = disputeView(en, d, true);
  assert.equal(v.kind, en.kind_waiting);
  assert.equal(v.state, en.st_accepted);
  assert.equal(v.tone, "good");
  assert.match(v.said, new RegExp(roleWord(en, "finance")));
  assert.match(v.claimed, /₹1,500/);
  assert.match(v.billed, /₹1,800/);
  assert.match(v.corrected, /₹1,600/);
  assert.match(v.answer, /Waiting fixed/);
  assert.equal(v.link, d.check);
  const hidden = disputeView(en, d, false);
  assert.equal(hidden.billed, "");
  assert.equal(hidden.corrected, "");
  const open = disputeView(en, { ...d, state: "open", answer: "", corrected: 0 }, true);
  assert.equal(open.state, en.st_open);
  assert.equal(open.answer, "");
  assert.equal(open.corrected, "");
  assert.equal(disputeView(en, { ...d, state: "kept" }, true).state, en.st_kept);
  assert.equal(disputeView(en, { ...d, byRole: "link" }, true).said, fmt(en.youSaid, { who: en.byLink, note: d.note }));
  // only the sealed slip's own check page is a link
  for (const bad of ["https://evil.example/#bAbC123xyz", "javascript:alert(1)", "https://watch.hushmile.com/#b<x>", "http://watch.hushmile.com/#bAbC123xyz"]) assert.equal(slipLink(bad), "", bad);
});

test("budgets: spent of the amount, near and over", () => {
  const b = budgetView(en, { costCentre: "CC-ENG", amount: 100000, spent: 85000, pct: 85, state: "near" });
  assert.equal(b.name, "CC-ENG");
  assert.match(b.line, /₹85,000/);
  assert.match(b.line, /₹1,00,000/);
  assert.match(b.line, /85/);
  assert.equal(b.state, en.b_near);
  assert.equal(b.tone, "warn");
  assert.equal(budgetView(en, { costCentre: "", amount: 1, spent: 2, pct: 200, state: "over" }).name, en.wholeCompany);
  assert.equal(budgetView(en, { costCentre: "", amount: 1, spent: 2, pct: 200, state: "over" }).tone, "warn");
});

test("refusals in plain words", () => {
  assert.equal(failText(en, { status: 409, body: { error: "already_open" } }), en.alreadyOpen);
  assert.equal(failText(en, { status: 400, body: { error: "bad_dispute" } }), en.badDispute);
  assert.equal(failText(en, { status: 404, body: { error: "not_found" }, asked: "dispute" }), en.tripGone);
  assert.equal(failText(en, { status: 404, body: {} }), en.badLink);
  assert.equal(failText(en, { status: 429, body: { error: "rate_limited" } }), en.tooMany);
  assert.equal(failText(en, { status: 429, body: {} }), en.busy);
  assert.equal(failText(en, { status: 403, body: { error: "forbidden" } }), en.nothingForRole);
  assert.equal(failText(en, { status: 401, body: {} }), en.signInAgain);
  assert.equal(failText(en, { status: 0, body: {} }), en.offline);
  assert.equal(signInError(en, { status: 503, body: {} }), en.noEmailSignIn);
  assert.equal(signInError(en, { status: 400, body: { error: "code_expired" } }), en.badCode);
});

test("reads go to the API as JSON; a lost network reads as offline", async () => {
  let seen;
  const res = await post("/client/company/disputes", { key: HEX }, async (url, init) => { seen = { url, init }; return { status: 200, json: async () => ({ lines: [] }) }; });
  assert.equal(seen.url, "https://api.hushmile.com/v1/client/company/disputes");
  assert.equal(seen.init.method, "POST");
  assert.deepEqual(JSON.parse(seen.init.body), { key: HEX });
  assert.deepEqual(res, { status: 200, body: { lines: [] } });
  assert.deepEqual(await post("/x", {}, async () => { throw new Error("down"); }), { status: 0, body: {} });
});

test("the page: strict CSP, its own script, no outside scripts, nothing private written", () => {
  assert.match(html, /http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self';/);
  assert.match(html, /connect-src https:\/\/api\.hushmile\.com;/);
  assert.match(html, /<script type="module" src="\.\/company-disputes\.js"><\/script>/);
  assert.equal([...html.matchAll(/<script/g)].length, 1);
  assert.doesNotMatch(html, /src="https?:/);
  assert.doesNotMatch(js, /\bimport\b[^;]*company-money\.js/, "the money page's own code runs on import");
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|eval\(|new Function/);
  // the page never asks for names, phones or booking ids; the one phone it reads is the travel
  // agency's own contact for trip questions (contactView), which the agency chose to show
  const own = js.replace(/^\/\/.*$/gm, "").replace(/export function contactView[\s\S]*?\n}\n/, "");
  for (const word of ["employee", "phone", "booking"]) assert.doesNotMatch(own, new RegExp(`\\.${word}`, "i"), word);
});

test("a trip line with no tolls or parking shows the fare alone", () => {
  for (const l of CD_LANGS) assert.ok(CD_STRINGS[l].fareOnly, l);
  const t = CD_STRINGS.en;
  const none = lineView(t, { hasFare: true, fare: 1200, charges: 0 }, true).money;
  assert.ok(!/tolls/.test(none), none);
  const some = lineView(t, { hasFare: true, fare: 1200, charges: 150 }, true).money;
  assert.match(some, /tolls and parking/);
});

test("the travel agency's contact for trip questions shows with call and email, in all five languages", () => {
  for (const l of CD_LANGS) {
    const t = CD_STRINGS[l];
    for (const k of ["contactLine", "contactCall", "contactMail"]) assert.ok(t[k] && t[k].includes("{"), `${l}.${k}`);
    const v = contactView(t, { name: "Ravi K", phone: "+91 98765 43210", email: "disputes@rrtravels.in" });
    assert.ok(v.line.includes("Ravi K"), l);
    assert.equal(v.call.href, "tel:+919876543210");
    assert.ok(v.call.text.includes("+91 98765 43210"));
    assert.equal(v.mail.href, "mailto:disputes@rrtravels.in");
  }
  const phoneOnly = contactView(en, { name: "", phone: "9876543210" });
  assert.equal(phoneOnly.line, "Your travel agency's contact for trip questions: 9876543210");
  assert.equal(phoneOnly.mail, null);
  assert.equal(contactView(en, null), null, "no contact set: nothing shown");
  assert.equal(contactView(en, undefined), null);
  assert.equal(contactView(en, { name: "X", phone: "call me", email: "nope" }), null, "nothing usable: nothing shown");
  assert.equal(contactView(en, { name: "X", email: "a@b.in\" onclick=\"x" }), null, "no markup in a link");
  assert.ok(js.includes("contactBox(b.contact)"), "the page shows the contact above the questions");
  assert.ok(js.includes(".filter(Boolean)"), "no contact leaves no empty box");
});
