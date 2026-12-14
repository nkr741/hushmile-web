// node --test test/*.mjs
// Corporate Phase 1 (API corp116) on the company page: sign-in with a code
// sent to a work email, what each role sees, signing many duty slips at once,
// incidents shared with the company, the papers check, purchase orders and TDS.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLanguage } from "../hushmile-viewer.js";
import * as G from "../gaps114.js";
import * as C from "../company116.js";
import { WORDS114 } from "../words114.js";

const here = new URL("..", import.meta.url);
const read = (name) => readFileSync(new URL(name, here), "utf8");
const KEY = "0123456789abcdef0123456789abcdef";
const SESSION = "fedcba9876543210fedcba9876543210";
const SESSION2 = "11112222333344445555666677778888";
const SLIP1 = "aaaaaaaaaaaaaaaabbbbbbbbbbbbbbbb";
const SLIP2 = "ccccccccccccccccdddddddddddddddd";
const TODAY = "2027-01-15";
const at = (h, m) => new Date(2027, 0, 15, h, m).getTime();
const tick = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };

function fakeFetch(answers) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
    const a = typeof answers === "function" ? answers(url, init) : answers;
    if (a instanceof Error) throw a;
    return { ok: a.status >= 200 && a.status < 300, status: a.status, json: async () => a.body, blob: async () => a.blob };
  };
  fn.calls = calls;
  return fn;
}

const PAGE = {
  agency: "RR Travels", customer: "Acme Software", today: TODAY,
  trips: [{ depart: at(9, 30), day: TODAY, from: "Kondapur", to: "Hitec City", vehicle: "TS09AB1234", status: "on_the_way", people: 3 }],
  slips: [
    { id: SLIP1, day: "2027-01-14", from: "Kondapur", to: "Airport", vehicle: "TS09AB1234", km: 42.36, hours: 3, startAt: at(6, 0), endAt: at(9, 0) },
    { id: SLIP2, day: "2027-01-13", from: "Airport", to: "Kondapur", vehicle: "TS09AB1234", km: 40, hours: 2, startAt: at(18, 0), endAt: at(20, 0) },
  ],
  invoices: [{ number: "RR/26-27/0012", day: "2026-12-31", dueDay: "2027-01-10", overdue: true, owed: 1200, total: 4500 }],
  owed: 1200,
  months: ["2027-01", "2026-12"],
};
const REPORT = { agency: "RR Travels", name: "Acme Software", month: "2027-01", trips: 1, done: 1, rows: [], costCentres: [] };
const MORE = {
  role: "admin",
  sees: ["trips", "slips", "sign", "invoices", "report", "incidents", "compliance", "pos", "tds"],
  incidents: [
    { kind: "breakdown", severity: "high", day: "2027-01-14", summary: "Tyre burst on ORR", state: "open" },
    { kind: "late", severity: "low", day: "2027-01-10", summary: "", state: "closed", action: "Driver briefed" },
    { kind: "strange", severity: "odd", day: "bad", state: "closed" },
  ],
  compliance: { kinds: ["permit", "fitness"], counts: { vehicles: { fit: 1, all: 2 }, drivers: { fit: 3, all: 3 }, guards: { fit: 0, all: 0 } } },
  pos: [{ po: "PO-7781", amount: 250000, used: 231000, left: 19000, from: "2026-04-01", to: "2027-03-31", state: "low" }, { po: "PO-1", amount: 10, used: 0, left: 10, to: "2027-03-31", state: "ok" }],
  tds: { fy: "2026-27", quarters: [{ quarter: 2, deducted: 3900, dueDay: "2026-11-15", state: "overdue" }, { quarter: 3, deducted: 1000, dueDay: "2027-02-15", state: "not_due" }, { quarter: 9, deducted: 1 }] },
};

const ACCOUNT = (over = {}) => ({ session: SESSION, agency: "RR Travels", customer: "Acme Software", role: "finance", sees: ["invoices", "report", "pos", "tds"], expiresAt: Date.now() + 3600e3, ...over });

// ---- The helpers ----------------------------------------------------------

test("who is asking: a link key, a sign-in, or nobody", () => {
  assert.deepEqual(C.credBody(KEY), { key: KEY });
  assert.deepEqual(C.credBody({ session: SESSION }), { session: SESSION });
  assert.equal(C.credBody("nope"), null);
  assert.equal(C.credBody({ session: "x" }), null);
  assert.equal(C.credBody(null), null);
});

test("a role sees only what the server says, and the link sees all", () => {
  assert.deepEqual(C.cleanSees(["tds", "made_up", "pos"], "finance"), ["pos", "tds"]);
  assert.deepEqual(C.cleanSees(null, "hr"), []);
  assert.equal(C.cleanSees([], "link").length, 10);
  assert.equal(C.cleanAccount({ session: "bad" }), null);
  assert.equal(C.cleanAccount({ ...ACCOUNT(), role: "boss" }).role, "hr", "an unknown role gets the narrowest view");
});

test("asking for a code checks the email first and says the same for any email", async () => {
  const none = fakeFetch({ status: 200, body: { sent: true } });
  assert.deepEqual(await C.askCode("not an email", "en", none), { error: "bad_email" });
  assert.equal(none.calls.length, 0);
  const ok = fakeFetch({ status: 200, body: { sent: true } });
  assert.deepEqual(await C.askCode("  Meera@Acme.TEST ", "te", ok), { sent: true });
  assert.equal(ok.calls[0].url, C.SIGNIN_API);
  assert.deepEqual(ok.calls[0].body, { email: "meera@acme.test", lang: "te" });
  for (const [status, error, want] of [[429, "rate_limited", "busy"], [502, "x", "not_sent"], [503, "x", "unavailable"]]) {
    assert.deepEqual(await C.askCode("a@b.co", "en", fakeFetch({ status, body: { error } })), { error: want });
  }
  assert.deepEqual(await C.askCode("a@b.co", "en", fakeFetch(new Error("offline"))), { error: "fail" });
});

test("checking the code: wrong, ended, locked, and the companies it opens", async () => {
  assert.deepEqual(await C.checkCode("a@b.co", "12a", fakeFetch({ status: 200, body: {} })), { error: "bad_code" });
  assert.deepEqual(await C.checkCode("a@b.co", "123456", fakeFetch({ status: 401, body: { error: "bad_code" } })), { error: "wrong_code" });
  assert.deepEqual(await C.checkCode("a@b.co", "123456", fakeFetch({ status: 401, body: { error: "code_expired" } })), { error: "code_expired" });
  assert.deepEqual(await C.checkCode("a@b.co", "123456", fakeFetch({ status: 401, body: { error: "code_locked" } })), { error: "code_expired" });
  assert.deepEqual(await C.checkCode("a@b.co", "123456", fakeFetch({ status: 200, body: { accounts: [{ session: "bad" }] } })), { error: "code_expired" });
  const ok = fakeFetch({ status: 200, body: { accounts: [ACCOUNT(), { ...ACCOUNT({ session: SESSION2, customer: "Orbit" }) }] } });
  const got = await C.checkCode("a@b.co", "123 456", ok);
  assert.equal(got.accounts.length, 2);
  assert.deepEqual(ok.calls[0].body, { email: "a@b.co", code: "123456" });
});

test("signing many slips sends each slip once, at most 50, and reads what was skipped", async () => {
  const ids = [SLIP1, SLIP1, "nope", ...Array.from({ length: 60 }, (_, i) => i.toString(16).padStart(32, "0"))];
  const f = fakeFetch({ status: 200, body: { signed: [SLIP1], skipped: [] } });
  const got = await C.signSlips({ session: SESSION }, ids, " Ravi ", [[1, 2]], f);
  assert.deepEqual(got, { signed: [SLIP1], skipped: [] });
  assert.equal(f.calls[0].url, C.SIGN_MANY_API);
  assert.equal(f.calls[0].body.slips.length, C.SIGN_MANY_MAX);
  assert.equal(f.calls[0].body.slips.filter((x) => x === SLIP1).length, 1);
  assert.equal(f.calls[0].body.session, SESSION);
  assert.equal(f.calls[0].body.key, undefined);
  assert.equal(f.calls[0].body.name, "Ravi");
  assert.deepEqual(await C.signSlips(KEY, ["nope"], "Ravi", [], f), { error: "gone" });
  assert.deepEqual(await C.signSlips(KEY, [SLIP1], "R", [], fakeFetch({ status: 400, body: {} })), { error: "need_more" });
  assert.deepEqual(await C.signSlips(KEY, [SLIP1], "Ravi", [], fakeFetch({ status: 401, body: {} })), { error: "sign_in" });
});

test("the Phase 1 parts are checked and trimmed, and lines read plainly", async () => {
  setLanguage("en");
  const f = fakeFetch({ status: 200, body: MORE });
  const m = await C.readMore(KEY, f);
  assert.deepEqual(f.calls[0].body, { key: KEY });
  assert.equal(m.incidents.length, 3);
  assert.equal(m.incidents[2].severity, "medium");
  assert.equal(m.incidents[2].day, "");
  assert.equal(m.tds.quarters.length, 2, "a quarter that is not 1 to 4 is dropped");
  const high = C.incidentLine(m.incidents[0]);
  assert.match(high.left, /Breakdown · High/);
  assert.match(high.right, /Tyre burst on ORR · Still open/);
  assert.equal(high.late, true);
  assert.match(C.incidentLine(m.incidents[1]).right, /Done: Driver briefed/);
  assert.match(C.incidentLine(m.incidents[2]).left, /^Other · Medium$/);
  const rows = C.complianceRows(m.compliance);
  assert.deepEqual(rows.map((r) => [r[1], r[2]]), [["1 of 2", true], ["3 of 3", false]], "guards with none to check are left out");
  const po = C.poLine(m.pos[0]);
  assert.match(po.left, /^PO-7781 · until /);
  assert.match(po.right, /₹2,31,000 used · ₹19,000 left · Running low/);
  assert.equal(po.late, true);
  assert.equal(C.poLine(m.pos[1]).late, false);
  assert.match(C.tdsLine(m.tds.quarters[0]).right, /₹3,900 deducted · Form 16A due by/);
  assert.equal(C.tdsLine(m.tds.quarters[1]).late, false);
  assert.match(C.tdsLine({ quarter: 1, deducted: 0, state: "mismatch" }).right, /does not match/);
  assert.deepEqual(await C.readMore("nope", f), { error: "not_found" });
  assert.deepEqual(await C.readMore(KEY, fakeFetch({ status: 401, body: {} })), { error: "sign_in" });
});

test("a kept sign-in ends on time and a broken one is dropped", () => {
  assert.equal(C.readSession(JSON.stringify(ACCOUNT()))?.session, SESSION);
  assert.equal(C.readSession(JSON.stringify(ACCOUNT({ expiresAt: Date.now() - 1 }))), null);
  assert.equal(C.readSession("{not json"), null);
  assert.equal(C.readSession(null), null);
  assert.equal(C.signInWord("wrong_code"), "coWrongCode");
  assert.equal(C.signInWord("what"), "coSignInFail");
});

test("every Phase 1 word is in all five languages and is not left in English", () => {
  const used = new Set([...`${read("company.js")}\n${read("company116.js")}`.matchAll(/["'](co[A-Z]\w*)["']/g)].map((x) => x[1]));
  for (const word of used) {
    assert.ok(WORDS114.en[word], `en ${word}`);
    for (const lang of ["hi", "te", "ta", "kn"]) {
      assert.ok(WORDS114[lang][word], `${lang} ${word}`);
      assert.notEqual(WORDS114[lang][word], WORDS114.en[word], `${lang} ${word} is still English`);
    }
  }
  assert.doesNotMatch(read("company116.js"), /console\.|localStorage|\?key=|\?session=/);
});

// ---- The page, with a small stand-in for the browser ------------------------

function fakeDom(html) {
  const ids = [...html.matchAll(/id="([\w-]+)"/g)].map((m) => m[1]);
  const hiddenAtStart = new Set([...html.matchAll(/id="([\w-]+)"[^>]*\shidden/g)].map((m) => m[1]));
  const make = (tag) => ({
    tag, children: [], listeners: {}, hidden: false, disabled: false, value: "", className: "", attrs: {}, width: 0, height: 0, _text: "",
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(" "); },
    set textContent(v) { this._text = String(v); this.children = []; },
    append(...kids) { this.children.push(...kids); },
    replaceChildren(...kids) { this.children = kids; this._text = ""; },
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    setPointerCapture() {}, scrollIntoView() {}, click() { (this.listeners.click || []).forEach((fn) => fn({})); }, remove() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 220 }),
    getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }),
  });
  const byId = Object.fromEntries(ids.map((id) => { const el = make("x"); el.hidden = hiddenAtStart.has(id); return [id, el]; }));
  const document = { documentElement: {}, title: "", body: make("body"), getElementById: (id) => byId[id] || null, createElement: (tag) => make(tag) };
  return { document, byId };
}

let caseNo = 0;
async function openPage({ hash = "", answer, session = null }) {
  const { document, byId } = fakeDom(read("company.html"));
  const fetchFn = fakeFetch(answer);
  const local = new Map([["hushmile-lang", "en"]]);
  const tab = new Map(session ? [[C.SESSION_STORE, JSON.stringify(session)]] : []);
  const store = (m) => ({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) });
  Object.assign(globalThis, { document, location: { hash, reload() {} }, localStorage: store(local), sessionStorage: store(tab), fetch: fetchFn, addEventListener() {} });
  Object.defineProperty(globalThis, "navigator", { value: { languages: ["en"], language: "en" }, configurable: true, writable: true });
  await import(`../company.js?case116=${++caseNo}`);
  await tick();
  return { byId, fetchFn, tab };
}

const server = (over = {}) => (url, init) => {
  const body = JSON.parse(init.body);
  if (over[url]) return over[url](body);
  if (url === C.SIGNIN_API) return { status: 200, body: { sent: true } };
  if (url === C.SIGNIN_VERIFY_API) return { status: 200, body: { accounts: [ACCOUNT({ role: "admin", sees: MORE.sees })] } };
  if (url === C.SIGNOUT_API) return { status: 200, body: {} };
  if (url === G.COMPANY_API) return { status: 200, body: PAGE };
  if (url === G.COMPANY_REPORT_API) return { status: 200, body: { ...REPORT, month: body.month } };
  if (url === C.MORE_API) return { status: 200, body: MORE };
  if (url === C.SIGN_MANY_API) return { status: 200, body: { signed: body.slips, skipped: [] } };
  return { status: 404, body: null };
};

test("with no link and no sign-in the page asks for a work email, and never calls the server", async () => {
  const { byId, fetchFn } = await openPage({ answer: server() });
  assert.equal(byId.signin.hidden, false);
  assert.equal(byId["signin-title"].textContent, "Sign in");
  assert.equal(byId["code-box"].hidden, true);
  for (const id of ["head", "trips", "slips", "bills", "report", "incidents", "papers", "pos", "tds"]) assert.equal(byId[id].hidden, true, id);
  assert.equal(fetchFn.calls.length, 0);
});

test("email, code, then the company page as the role allows", async () => {
  const { byId, fetchFn, tab } = await openPage({ answer: server() });
  byId.email.value = "nope";
  byId["send-code"].click();
  await tick();
  assert.equal(byId["signin-msg"].textContent, WORDS114.en.coBadEmail);
  byId.email.value = "meera@acme.test";
  byId["send-code"].click();
  await tick();
  assert.equal(byId["code-box"].hidden, false);
  assert.equal(byId["signin-msg"].textContent, WORDS114.en.coCodeSent);
  byId.code.value = "123456";
  byId["check-code"].click();
  await tick(40);
  assert.equal(byId.signin.hidden, true);
  assert.equal(byId.head.hidden, false);
  assert.equal(byId.who.textContent, "Signed in · Company admin");
  assert.ok(tab.get(C.SESSION_STORE), "kept in this tab only");
  for (const id of ["trips", "slips", "bills", "report", "incidents", "papers", "pos", "tds"]) assert.equal(byId[id].hidden, false, id);
  // Every read after sign-in carries the sign-in, never a key.
  for (const c of fetchFn.calls.filter((c) => [G.COMPANY_API, G.COMPANY_REPORT_API, C.MORE_API].includes(c.url))) {
    assert.equal(c.body.session, SESSION);
    assert.equal(c.body.key, undefined);
  }
  assert.equal(byId["incident-list"].children.length, 3);
  assert.match(byId["papers-facts"].textContent, /Vehicles with papers in order 1 of 2/);
  assert.equal(byId["po-list"].children.length, 2);
  assert.equal(byId["tds-title"].textContent, "TDS certificates, 2026-27");
  assert.equal(byId["tds-list"].children.length, 2);
  // Sign out drops it here and tells the server.
  byId["sign-out"].click();
  await tick();
  assert.equal(byId.signin.hidden, false);
  assert.equal(byId.head.hidden, true);
  assert.equal(tab.get(C.SESSION_STORE), undefined);
  assert.equal(byId["signin-msg"].textContent, WORDS114.en.coSignedOut);
  assert.ok(fetchFn.calls.some((c) => c.url === C.SIGNOUT_API && c.body.session === SESSION));
});

test("a wrong code says so and keeps the email; one email with two companies picks one", async () => {
  let wrong = true;
  const two = { [C.SIGNIN_VERIFY_API]: () => (wrong ? { status: 401, body: { error: "bad_code" } } : { status: 200, body: { accounts: [ACCOUNT(), ACCOUNT({ session: SESSION2, customer: "Orbit Labs" })] } }) };
  const { byId, fetchFn } = await openPage({ answer: server(two) });
  byId.email.value = "meera@acme.test";
  byId["send-code"].click();
  await tick();
  byId.code.value = "111111";
  byId["check-code"].click();
  await tick();
  assert.equal(byId["signin-msg"].textContent, WORDS114.en.coWrongCode);
  wrong = false;
  byId["check-code"].click();
  await tick();
  assert.equal(byId["pick-title"].hidden, false);
  assert.equal(byId["pick-list"].children.length, 2);
  assert.match(byId["pick-list"].children[1].textContent, /Orbit Labs · RR Travels/);
  byId["pick-list"].children[1].children.at(-1).click();
  await tick(40);
  assert.equal(byId.signin.hidden, true);
  assert.equal(fetchFn.calls.find((c) => c.url === G.COMPANY_API).body.session, SESSION2);
});

test("a finance sign-in sees bills, report, POs and TDS, and no trips, slips or incidents", async () => {
  const finance = { [C.MORE_API]: () => ({ status: 200, body: { role: "finance", sees: ACCOUNT().sees, pos: MORE.pos, tds: MORE.tds } }) };
  const { byId, fetchFn } = await openPage({ session: ACCOUNT(), answer: server(finance) });
  assert.equal(byId.signin.hidden, true);
  assert.equal(byId.who.textContent, "Signed in · Finance team");
  for (const id of ["bills", "report", "pos", "tds"]) assert.equal(byId[id].hidden, false, id);
  for (const id of ["trips", "slips", "incidents", "papers"]) assert.equal(byId[id].hidden, true, id);
  assert.ok(fetchFn.calls.some((c) => c.url === C.MORE_API));
});

test("a role that sees none of the Phase 1 parts never asks for them", async () => {
  const hr = ACCOUNT({ role: "hr", sees: ["trips"] });
  const { byId, fetchFn } = await openPage({ session: hr, answer: server() });
  assert.equal(byId.trips.hidden, false);
  assert.ok(!fetchFn.calls.some((c) => c.url === C.MORE_API || c.url === G.COMPANY_REPORT_API));
  for (const id of ["slips", "bills", "report", "incidents", "papers", "pos", "tds"]) assert.equal(byId[id].hidden, true, id);
});

test("a sign-in the server has ended asks to sign in again and forgets it here", async () => {
  const ended = { [G.COMPANY_API]: () => ({ status: 401, body: { error: "session" } }) };
  const { byId, tab } = await openPage({ session: ACCOUNT(), answer: server(ended) });
  assert.equal(byId.signin.hidden, false);
  assert.equal(byId["signin-msg"].textContent, WORDS114.en.coSignInAgain);
  assert.equal(tab.get(C.SESSION_STORE), undefined);
  // An ended sign-in kept in the tab is never sent at all.
  const old = await openPage({ session: ACCOUNT({ expiresAt: Date.now() - 1000 }), answer: server() });
  assert.equal(old.byId.signin.hidden, false);
  assert.equal(old.fetchFn.calls.length, 0);
});

test("sign all: one name and signature for every slip waiting", async () => {
  let skip = false;
  const many = { [C.SIGN_MANY_API]: (b) => ({ status: 200, body: skip ? { signed: [b.slips[0]], skipped: [b.slips[1]] } : { signed: b.slips, skipped: [] } }) };
  const { byId, fetchFn } = await openPage({ hash: `#m${KEY}`, answer: server(many) });
  assert.equal(byId["sign-all-row"].hidden, false);
  assert.equal(byId["sign-all"].textContent, "Sign all 2");
  byId["sign-all"].click();
  assert.equal(byId.signing.hidden, false);
  assert.equal(byId["slip-head"].textContent, "Sign 2 duty slips");
  assert.match(byId["slip-facts"].textContent, /Duty slips 2/);
  assert.match(byId["slip-facts"].textContent, /Distance in all 82\.4 km/);
  byId.name.value = "Ravi Kumar";
  const pad = byId.pad;
  pad.listeners.pointerdown[0]({ pointerId: 1, clientX: 10, clientY: 10 });
  for (let i = 1; i < 12; i++) pad.listeners.pointermove[0]({ clientX: 10 + i * 20, clientY: 10 + i * 10 });
  pad.listeners.pointerup[0]({});
  byId.sign.click();
  await tick();
  const call = fetchFn.calls.find((c) => c.url === C.SIGN_MANY_API);
  assert.deepEqual(call.body.slips, [SLIP1, SLIP2]);
  assert.equal(call.body.key, KEY);
  assert.equal(call.body.name, "Ravi Kumar");
  assert.equal(byId.signing.hidden, true);
  assert.equal(byId.msg.textContent, WORDS114.en.coSignedAll);
  assert.equal(byId["slips-none"].hidden, false);
  assert.equal(byId["sign-all-row"].hidden, true);
  // Some already signed elsewhere: say so and read the page again.
  skip = true;
  const again = await openPage({ hash: `#m${KEY}`, answer: server(many) });
  again.byId["sign-all"].click();
  again.byId.name.value = "Ravi Kumar";
  again.byId.pad.listeners.pointerdown[0]({ pointerId: 1, clientX: 10, clientY: 10 });
  for (let i = 1; i < 12; i++) again.byId.pad.listeners.pointermove[0]({ clientX: 10 + i * 20, clientY: 10 + i * 10 });
  again.byId.sign.click();
  await tick();
  assert.equal(again.byId.msg.textContent, WORDS114.en.coSignedSome);
  assert.equal(again.fetchFn.calls.filter((c) => c.url === G.COMPANY_API).length, 2);
});

test("a role without sign gets no sign buttons; one slip needs no Sign all", async () => {
  const look = ACCOUNT({ role: "transport", sees: ["trips", "slips"] });
  const { byId } = await openPage({ session: look, answer: server() });
  assert.equal(byId.slips.hidden, false);
  assert.equal(byId["sign-all-row"].hidden, true);
  assert.equal(byId["slip-list"].children[0].children.length, 2, "no Review button");
  const one = await openPage({ hash: `#m${KEY}`, answer: server({ [G.COMPANY_API]: () => ({ status: 200, body: { ...PAGE, slips: [PAGE.slips[0]] } }) }) });
  assert.equal(one.byId["sign-all-row"].hidden, true);
});

test("a /more that fails leaves the rest of the page as it was", async () => {
  const { byId } = await openPage({ hash: `#m${KEY}`, answer: server({ [C.MORE_API]: () => ({ status: 503, body: {} }) }) });
  assert.equal(byId.head.hidden, false);
  assert.equal(byId.msg.textContent, "");
  for (const id of ["incidents", "papers", "pos", "tds"]) assert.equal(byId[id].hidden, true, id);
});

test("the page reads in Telugu, Hindi, Tamil and Kannada once signed in", async () => {
  for (const lang of ["te", "hi", "ta", "kn"]) {
    const { byId } = await openPage({ session: ACCOUNT({ role: "admin", sees: MORE.sees }), answer: server() });
    byId.lang.value = lang;
    byId.lang.listeners.change[0]({});
    assert.equal(byId["tds-title"].textContent, WORDS114[lang].coTdsTitle.replace("{fy}", "2026-27"), lang);
    assert.equal(byId["pos-title"].textContent, WORDS114[lang].coPos, lang);
    assert.equal(byId["incidents-title"].textContent, WORDS114[lang].coIncidents, lang);
  }
  setLanguage("en");
});

test("audit: a security or admin sign-in keeps the server's \"live\", so the company page links the security desk", () => {
  const a = C.cleanAccount({ ...ACCOUNT(), role: "security", sees: ["trips", "report", "incidents", "compliance", "live"] });
  assert.ok(a.sees.includes("live"));
  assert.equal(C.seesLive((w) => a.sees.includes(w)), true);
  const kept = C.readSession(JSON.stringify(a));
  assert.ok(kept.sees.includes("live"), "the tab's saved sign-in keeps it for company-live.html");
  const hr = C.cleanAccount({ ...ACCOUNT(), role: "hr", sees: ["trips", "report"] });
  assert.equal(C.seesLive((w) => hr.sees.includes(w)), false);
  assert.ok(C.cleanSees([], "link").includes("live"));
});
