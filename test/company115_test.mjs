// node --test test/
// Corporate clients (API 1.6.10): the company page at #m<key>. A standing
// link the travel office shares with a company: trips today and tomorrow,
// duty slips to sign, open bills and the monthly trip and safety report.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLanguage } from "../hushmile-viewer.js";
import { checkHash } from "../passkeys.js";
import * as G from "../gaps114.js";
import { WORDS114 } from "../words114.js";
import { MORE_API } from "../company116.js";

const here = new URL("..", import.meta.url);
const read = (name) => readFileSync(new URL(name, here), "utf8");
const KEY = "0123456789abcdef0123456789abcdef";
const SLIP = "aaaaaaaaaaaaaaaabbbbbbbbbbbbbbbb";
const TODAY = "2027-01-15";
const at = (h, m) => new Date(2027, 0, 15, h, m).getTime();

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
  agency: "RR Travels",
  customer: "Acme Software",
  today: TODAY,
  trips: [
    { depart: at(9, 30), day: TODAY, from: "Kondapur", to: "Hitec City", vehicle: "TS09AB1234", status: "on_the_way", people: 3 },
    { depart: at(22, 0) + 86400000, day: "2027-01-16", from: "Hitec City", to: "Kukatpally", vehicle: "TS09 NT 0001", status: "booked", people: 0 },
    { depart: at(7, 0), day: TODAY, from: "A", to: "B", vehicle: "", status: "weird", people: -2 },
  ],
  slips: [{ id: SLIP, day: "2027-01-14", from: "Kondapur", to: "Airport", vehicle: "TS09AB1234", km: 42.36, hours: 3, startAt: at(6, 0), endAt: at(9, 0) }, { id: "not-a-slip", day: TODAY }],
  invoices: [{ number: "RR/26-27/0012", day: "2026-12-31", dueDay: "2027-01-10", overdue: true, owed: 1200, total: 4500 }],
  owed: 1200,
  months: ["2027-01", "2026-12", "bad", "2026-11"],
};

const REPORT = {
  agency: "RR Travels", customer: "", name: "Acme Software", month: "2027-01", trips: 4, done: 3, cancelled: 1, open: 0, onTime: 2, late: 1, onTimePct: 67, avgLateMin: 12,
  night: 2, checkinDone: 1, checkinMissed: 1, escortNeeded: 1, escortMissing: 1, dropCodeNeeded: 1, dropCodeVerified: 1, dropCodeMissing: 0, sos: 0, noShows: 1, gaps: 0, km: 81.25, ruleGaps: 2, nightRules: true,
  costCentres: [{ name: "Engineering", trips: 3, km: 70 }, { name: "-", trips: 1, km: 11.25 }],
  rows: [
    { day: "2027-01-03", from: "Kondapur", to: "Hitec City", vehicle: "TS09AB1234", depart: at(22, 30), status: "done", lateMin: 12, night: true, checkin: "missed", escort: "missing", dropCode: "verified", sos: false, ruleGaps: 2 },
    { day: "2027-01-04", from: "A", to: "B", vehicle: "TS09AB1234", depart: at(9, 0), status: "done", onTime: true, night: false, checkin: "na", escort: "na", dropCode: "na", sos: false, ruleGaps: 0 },
    { day: "2027-01-05", from: "A", to: "B", vehicle: "", depart: at(9, 0), status: "cancelled", night: false, checkin: "na", escort: "na", dropCode: "na", sos: false, ruleGaps: 0 },
  ],
};

test("#m<key> opens the company page; #s and #c keep theirs", () => {
  assert.equal(G.pageFor(`#m${KEY}`), `./company.html#m${KEY}`);
  assert.equal(G.pageFor(`m${KEY.toUpperCase()}`), `./company.html#m${KEY}`);
  assert.equal(G.pageFor(`#s${KEY}`), `./sign.html#s${KEY}`);
  assert.equal(G.pageFor(`#c${KEY}`), `./statement.html#c${KEY}`);
  assert.equal(G.pageFor(`#m${KEY}x`), "");
  assert.equal(G.pageFor("#mAAECAwQFBgcICQoLDA0ODw"), "");
  assert.equal(checkHash(`m${KEY}`), "", "the check page does not take a company key");
  assert.equal(G.pageKey(`#m${KEY.toUpperCase()}`, "m"), KEY);
  assert.equal(G.pageKey(`#c${KEY}`, "m"), null);
});

test("company page: the key goes only in a POST body; what comes back is checked", async () => {
  const fetchFn = fakeFetch({ status: 200, body: PAGE });
  const got = await G.readCompany(KEY, fetchFn);
  assert.equal(fetchFn.calls.length, 1);
  assert.equal(fetchFn.calls[0].url, G.COMPANY_API);
  assert.ok(!fetchFn.calls[0].url.includes(KEY));
  assert.equal(fetchFn.calls[0].init.method, "POST");
  assert.deepEqual(fetchFn.calls[0].body, { key: KEY });
  assert.equal(got.agency, "RR Travels");
  assert.equal(got.trips.length, 3);
  assert.equal(got.trips[2].status, "booked", "an unknown status reads as booked");
  assert.equal(got.trips[2].people, 0);
  assert.deepEqual(got.slips.map((s) => s.id), [SLIP], "a slip with a bad id is dropped");
  assert.deepEqual(got.months, ["2027-01", "2026-12", "2026-11"]);
  assert.equal(got.owed, 1200);
  // Anything odd from the server is dropped, never shown raw.
  const odd = G.cleanCompany({ trips: "x", slips: [null], invoices: [{ owed: "a lot" }], months: null, agency: 7 });
  assert.deepEqual([odd.trips, odd.slips, odd.months, odd.agency, odd.invoices[0].owed], [[], [], [], "", 0]);
});

test("company page: not found, turned off, ended, busy and offline each say so", async () => {
  const cases = [
    [{ status: 404, body: { error: "not_found" } }, "not_found"],
    [{ status: 410, body: { error: "off" } }, "off"],
    [{ status: 410, body: { error: "expired" } }, "expired"],
    [{ status: 429, body: { error: "rate_limited" } }, "busy"],
    [{ status: 500, body: null }, "fail"],
    [new Error("offline"), "fail"],
  ];
  for (const [answer, error] of cases) assert.equal((await G.readCompany(KEY, fakeFetch(answer))).error, error, error);
  const none = fakeFetch({ status: 200, body: PAGE });
  assert.equal((await G.readCompany("nope", none)).error, "not_found");
  assert.equal(none.calls.length, 0, "a bad key is never sent");
  for (const [error, word] of [["not_found", "coNotFound"], ["off", "coOff"], ["expired", "coExpired"], ["busy", "coBusy"], ["fail", "coFail"], ["what", "coFail"]]) assert.equal(G.companyErrorWord(error), word);
});

test("monthly report: month checked, key in the body, PDF as a file", async () => {
  const fetchFn = fakeFetch({ status: 200, body: REPORT });
  const rep = await G.readCompanyReport(KEY, "2027-01", fetchFn);
  assert.equal(fetchFn.calls[0].url, G.COMPANY_REPORT_API);
  assert.deepEqual(fetchFn.calls[0].body, { key: KEY, month: "2027-01" });
  assert.equal(rep.rows.length, 3);
  assert.equal((await G.readCompanyReport(KEY, "January", fetchFn)).error, "fail");
  assert.equal(fetchFn.calls.length, 1, "a bad month is never sent");
  assert.equal((await G.readCompanyReport(KEY, "2027-01", fakeFetch({ status: 410, body: { error: "off" } }))).error, "off");
  const pdf = fakeFetch({ status: 200, blob: "PDF" });
  assert.equal(await G.companyReportPdf(KEY, "2027-01", pdf), "PDF");
  assert.equal(pdf.calls[0].url, G.COMPANY_REPORT_PDF_API);
  assert.deepEqual(pdf.calls[0].body, { key: KEY, month: "2027-01" });
  assert.equal(await G.companyReportPdf(KEY, "2027-01", fakeFetch({ status: 410, body: { error: "expired" } })), null);
  assert.equal(await G.companyReportPdf(KEY, "2027-01", fakeFetch(new Error("offline"))), null);
});

test("signing a slip on the company page: name and strokes only; each refusal is told apart", async () => {
  const packed = [[0, 0, 100, 100, 200, 200, 300, 300, 400, 400, 500, 500, 600, 600, 700, 700]];
  const ok = fakeFetch({ status: 200, body: { state: "signed", signer: "Ravi", via: "portal" } });
  const got = await G.signCompanySlip(KEY, SLIP, "  Ravi ", packed, ok);
  assert.equal(got.state, "signed");
  assert.equal(ok.calls[0].url, G.COMPANY_SLIP_API);
  assert.deepEqual(ok.calls[0].body, { key: KEY, slip: SLIP, name: "Ravi", strokes: packed });
  const cases = [[409, "signed"], [400, "need_more"], [404, "gone"], [429, "busy"], [500, "fail"]];
  for (const [status, error] of cases) assert.equal((await G.signCompanySlip(KEY, SLIP, "Ravi", packed, fakeFetch({ status, body: { error: "x" } }))).error, error);
  assert.equal((await G.signCompanySlip(KEY, SLIP, "Ravi", packed, fakeFetch({ status: 410, body: { error: "off" } }))).error, "off");
  assert.equal((await G.signCompanySlip(KEY, SLIP, "Ravi", packed, fakeFetch({ status: 410, body: { error: "expired" } }))).error, "expired");
  assert.equal((await G.signCompanySlip(KEY, SLIP, "Ravi", packed, fakeFetch(new Error("offline")))).error, "fail");
  assert.equal((await G.signCompanySlip(KEY, "../x", "Ravi", packed, ok)).error, "gone");
});

test("lines: today and tomorrow, status words, bills, report facts and flags", () => {
  setLanguage("en");
  const page = G.cleanCompany(PAGE);
  const first = G.companyTripLine(page.trips[0], TODAY);
  assert.match(first.left, /^Today · 9:30[\s ]am · Kondapur → Hitec City$/);
  assert.match(first.right, /On the way · Riders: 3$/);
  const second = G.companyTripLine(page.trips[1], TODAY);
  assert.match(second.left, /^Tomorrow · /);
  assert.ok(!second.right.includes("Riders"), "no rider count when none were set");
  assert.deepEqual(G.companySlipLine(page.slips[0]), { left: "14 Jan 2027 · Kondapur → Airport", right: `${G.slipRows({ vehicle: "TS09AB1234" })[0][1]} · 42.4 km` });
  const bill = G.companyBillLine(page.invoices[0]);
  assert.equal(bill.late, true);
  assert.match(bill.right, /₹4,500 · Still owed ₹1,200|₹4,500 · .*₹1,200/);
  assert.match(bill.right, /Overdue/);

  const facts = Object.fromEntries(G.reportFacts(REPORT).map(([l, v, bad]) => [l, [v, bad]]));
  assert.deepEqual(facts.Trips, ["4", false]);
  assert.deepEqual(facts["On time"], ["67%", false]);
  assert.deepEqual(facts["Average delay"], ["12 min", false]);
  assert.deepEqual(facts["Night check-ins missed"], ["1", true]);
  assert.deepEqual(facts["Escort missing"], ["1", true]);
  assert.deepEqual(facts["Drop-off code checked"], ["1", false]);
  assert.ok(!("Drop-off code missing" in facts), "a zero safety miss is not listed");
  assert.ok(!("SOS pressed" in facts));
  assert.deepEqual(facts["Distance (km)"], ["81.3", false]);
  assert.deepEqual(facts["Safety rules not met"], ["2", true]);
  // A month with no night trips shows no check-in lines at all.
  const day = Object.fromEntries(G.reportFacts({ trips: 1, done: 1, km: 5 }).map(([l, v]) => [l, v]));
  assert.ok(!("Night trips" in day) && !("Night check-ins done" in day));

  const rows = REPORT.rows.map(G.reportRowLine);
  assert.match(rows[0].right, /12 min late · Night · Check-in missed · Escort missing$/);
  assert.equal(rows[0].late, true);
  assert.match(rows[1].right, /On time$/);
  assert.equal(rows[1].late, false);
  assert.match(rows[2].right, /^Cancelled$/);
  assert.deepEqual(G.costCentreLines(REPORT).map((c) => c.left), ["Engineering", "No cost centre"]);
  assert.equal(G.costCentreLines(REPORT)[1].right, "Trips 1 · 11.3 km");
});

test("month names and every company word in the five languages", () => {
  for (const lang of ["en", "hi", "te", "ta", "kn"]) {
    setLanguage(lang);
    const m = G.monthText("2027-01");
    assert.match(m, /^\S+ 2027$/, lang);
    assert.ok(!m.includes("2027-01"), lang);
    for (const r of [...G.reportFacts(REPORT), ...REPORT.rows.map((x) => [G.reportRowLine(x).right])]) {
      for (const cell of r) if (typeof cell === "string") assert.ok(!/\{\w+\}|^co[A-Z]/.test(cell), `${lang}: ${cell}`);
    }
  }
  setLanguage("en");
  assert.equal(G.monthText("2027-13"), "2027-13");
  const co = Object.keys(WORDS114.en).filter((k) => k.startsWith("co"));
  assert.ok(co.length >= 50);
  for (const lang of ["hi", "te", "ta", "kn"]) for (const k of co) assert.ok(WORDS114[lang][k] && WORDS114[lang][k] !== WORDS114.en[k], `${lang}.${k}`);
  // Every word the page and its helpers ask for exists.
  const used = new Set([...`${read("company.js")}\n${read("gaps114.js")}\n${read("company116.js")}`.matchAll(/["'](co[A-Z]\w*|slip[A-Z]\w*|st[A-Z]\w*)["']/g)].map((x) => x[1]));
  for (const k of used) assert.ok(WORDS114.en[k], `missing word ${k}`);
});

test("company page: strict CSP, no inline code, every element the script uses exists, no key in a URL", () => {
  const html = read("company.html");
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; connect-src https:\/\/api\.hushmile\.com;/);
  assert.doesNotMatch(html, /<script>(?!<)/);
  assert.doesNotMatch(html, /style="/);
  assert.match(html, /noindex/);
  assert.match(html, /name="referrer" content="no-referrer"/);
  assert.match(html, /<script type="module" src="\.\/company\.js"><\/script>/);
  const js = read("company.js");
  for (const [, id] of js.matchAll(/\$\("([\w-]+)"\)/g)) assert.match(html, new RegExp(`id="${id}"`), id);
  for (const id of ["head", "trips", "slips", "bills", "report"]) assert.match(js, new RegExp(`"${id}"`), id);
  assert.doesNotMatch(js, /console\.|getUserMedia|capture=|mediaDevices|\?key=|localStorage\.setItem\("[^h]/);
  assert.match(js, /packStrokes/);
  const css = read("page114.css");
  assert.match(css, /button, \.btn \{[^}]*min-height:48px/, "tap targets of 48px");
  assert.match(css, /\.list li \{[^}]*flex-wrap: wrap/, "list lines wrap on a narrow screen");
  assert.match(css, /overflow-wrap: anywhere/, "long names never push the page wider");
  assert.doesNotMatch(css, /(?<!max-)width:\s*(3[3-9]\d|[4-9]\d\d)px/, "no fixed width wider than a 320px phone");
});

// ---- The page itself, with a small stand-in for the browser ---------------

function fakeDom(html) {
  const ids = [...html.matchAll(/id="([\w-]+)"/g)].map((m) => m[1]);
  const hiddenAtStart = new Set([...html.matchAll(/id="([\w-]+)"[^>]*\shidden/g)].map((m) => m[1]));
  const make = (tag) => {
    const el = {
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
    };
    return el;
  };
  const byId = Object.fromEntries(ids.map((id) => { const el = make("x"); el.hidden = hiddenAtStart.has(id); return [id, el]; }));
  const document = { documentElement: {}, title: "", body: make("body"), getElementById: (id) => byId[id] || null, createElement: (tag) => Object.assign(make(tag), tag === "a" ? { href: "" } : {}) };
  return { document, byId };
}

let caseNo = 0;
async function openPage({ hash = `#m${KEY}`, answer, lang = "en" }) {
  const { document, byId } = fakeDom(read("company.html"));
  const fetchFn = fakeFetch(answer);
  const store = new Map(lang ? [["hushmile-lang", lang]] : []);
  Object.assign(globalThis, {
    document,
    location: { hash, reload() {} },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    fetch: fetchFn,
    addEventListener() {},
  });
  Object.defineProperty(globalThis, "navigator", { value: { languages: ["en"], language: "en" }, configurable: true, writable: true });
  await import(`../company.js?case=${++caseNo}`);
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  return { byId, fetchFn };
}

const portal = (overrides = {}) => (url, init) => {
  const body = JSON.parse(init.body);
  if (url === G.COMPANY_API) return overrides.page || { status: 200, body: PAGE };
  if (url === G.COMPANY_REPORT_API) return overrides.report?.(body) || { status: 200, body: { ...REPORT, month: body.month } };
  if (url === G.COMPANY_SLIP_API) return overrides.slip || { status: 200, body: { state: "signed", signer: body.name } };
  if (url === G.COMPANY_REPORT_PDF_API) return { status: 200, blob: "PDF" };
  return { status: 404, body: null };
};

test("the page shows trips, slips, bills and this month's report, with nothing left blank", async () => {
  const { byId, fetchFn } = await openPage({ answer: portal() });
  assert.equal(byId.title.textContent, "Company page");
  assert.equal(byId.msg.textContent, "");
  assert.equal(byId.agency.textContent, "RR Travels");
  assert.equal(byId.customer.textContent, "Acme Software");
  assert.equal(byId.owed.textContent, "₹1,200");
  for (const id of ["head", "trips", "slips", "bills", "report", "report-body"]) assert.equal(byId[id].hidden, false, id);
  assert.equal(byId.signing.hidden, true);
  assert.equal(byId["trip-list"].children.length, 3);
  assert.match(byId["trip-list"].children[0].textContent, /Today .*Kondapur → Hitec City .*On the way/);
  assert.equal(byId["slips-title"].textContent, "Duty slips to sign (1)");
  assert.equal(byId["slips-none"].hidden, true);
  assert.equal(byId["bill-list"].children.length, 1);
  assert.equal(byId.months.children.length, 3);
  assert.equal(byId.months.children[0].attrs["aria-pressed"], "true");
  assert.match(byId["report-facts"].textContent, /Trips 4/);
  assert.equal(byId["report-rules"].hidden, false);
  assert.equal(byId["cc-title"].hidden, false);
  assert.equal(byId["row-list"].children.length, 3);
  assert.equal(byId["retry-row"].hidden, true);
  // Three reads (the page, the month's report and the Phase 1 parts), all with the key in the body only.
  assert.deepEqual(fetchFn.calls.map((c) => [c.url, c.body.key, c.body.month]), [[G.COMPANY_API, KEY, undefined], [G.COMPANY_REPORT_API, KEY, "2027-01"], [MORE_API, KEY, undefined]]);
  // Another month.
  byId.months.children[1].click();
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  assert.equal(fetchFn.calls.at(-1).body.month, "2026-12");
  assert.equal(byId.months.children[1].attrs["aria-pressed"], "true");
});

test("an empty company says so in every box instead of leaving it blank", async () => {
  const { byId } = await openPage({ answer: portal({ page: { status: 200, body: { ...PAGE, trips: [], slips: [], invoices: [], owed: 0 } }, report: () => ({ status: 200, body: { trips: 0, rows: [], costCentres: [] } }) }) });
  assert.equal(byId["trips-none"].hidden, false);
  assert.equal(byId["trips-none"].textContent, "No trips are booked for today or tomorrow.");
  assert.equal(byId["slips-none"].hidden, false);
  assert.equal(byId["bills-none"].hidden, false);
  assert.equal(byId["report-msg"].textContent, "No trips in this month.");
  assert.equal(byId.pdf.hidden, true);
});

test("signing a slip on the page: open, sign, back to the list with the slip gone", async () => {
  const { byId, fetchFn } = await openPage({ answer: portal() });
  const open = byId["slip-list"].children[0].children.at(-1);
  assert.equal(open.textContent, "Check and sign");
  open.click();
  assert.equal(byId.signing.hidden, false);
  assert.equal(byId.trips.hidden, true, "the list steps aside while signing");
  assert.match(byId["slip-facts"].textContent, /Kondapur → Airport/);
  // Too little: no call.
  byId.sign.click();
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  assert.equal(byId.msg.textContent, WORDS114.en.slipNeedMore);
  assert.ok(!fetchFn.calls.some((c) => c.url === G.COMPANY_SLIP_API));
  // Draw and sign.
  byId.name.value = "Ravi Kumar";
  const pad = byId.pad;
  pad.listeners.pointerdown[0]({ pointerId: 1, clientX: 10, clientY: 10 });
  for (let i = 1; i < 12; i++) pad.listeners.pointermove[0]({ clientX: 10 + i * 20, clientY: 10 + i * 10 });
  pad.listeners.pointerup[0]({});
  byId.sign.click();
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  const call = fetchFn.calls.find((c) => c.url === G.COMPANY_SLIP_API);
  assert.equal(call.body.slip, SLIP);
  assert.equal(call.body.name, "Ravi Kumar");
  assert.ok(call.body.strokes[0].length >= 16);
  assert.equal(byId.signing.hidden, true);
  assert.equal(byId.msg.textContent, "Duty slip signed. Thank you.");
  assert.equal(byId["slips-none"].hidden, false);
  // Back without signing leaves the slip there.
  const again = await openPage({ answer: portal() });
  again.byId["slip-list"].children[0].children.at(-1).click();
  again.byId.back.click();
  assert.equal(again.byId.signing.hidden, true);
  assert.equal(again.byId["slip-list"].children.length, 1);
});

test("a slip signed elsewhere, or a link turned off while signing, never leaves a dead end", async () => {
  const gone = await openPage({ answer: portal({ slip: { status: 404, body: { error: "not_found" } } }) });
  gone.byId["slip-list"].children[0].children.at(-1).click();
  gone.byId.name.value = "Ravi Kumar";
  const pad = gone.byId.pad;
  pad.listeners.pointerdown[0]({ pointerId: 1, clientX: 0, clientY: 0 });
  for (let i = 1; i < 12; i++) pad.listeners.pointermove[0]({ clientX: i * 20, clientY: i * 10 });
  gone.byId.sign.click();
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  assert.equal(gone.byId.signing.hidden, true);
  assert.equal(gone.byId.trips.hidden, false, "back on the page, read again");
  assert.equal(gone.fetchFn.calls.filter((c) => c.url === G.COMPANY_API).length, 2);

  const off = await openPage({ answer: portal({ slip: { status: 410, body: { error: "off" } } }) });
  off.byId["slip-list"].children[0].children.at(-1).click();
  off.byId.name.value = "Ravi Kumar";
  off.byId.pad.listeners.pointerdown[0]({ pointerId: 1, clientX: 0, clientY: 0 });
  for (let i = 1; i < 12; i++) off.byId.pad.listeners.pointermove[0]({ clientX: i * 20, clientY: i * 10 });
  off.byId.sign.click();
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  assert.equal(off.byId.signing.hidden, true);
  assert.equal(off.byId.msg.textContent, "This link was turned off by the travel office. Ask them for a new one.");
});

test("error states: not found, off, ended, busy and offline; retry where it can help", async () => {
  const cases = [
    [{ status: 404, body: { error: "not_found" } }, "coNotFound", false],
    [{ status: 410, body: { error: "off" } }, "coOff", false],
    [{ status: 410, body: { error: "expired" } }, "coExpired", false],
    [{ status: 429, body: { error: "rate_limited" } }, "coBusy", true],
    [new Error("offline"), "coFail", true],
  ];
  for (const [answer, word, retry] of cases) {
    const { byId } = await openPage({ answer });
    assert.equal(byId.msg.textContent, WORDS114.en[word], word);
    assert.equal(byId.msg.className, "msg bad");
    assert.equal(byId["retry-row"].hidden, !retry, word);
    for (const id of ["head", "trips", "slips", "bills", "report", "signing"]) assert.equal(byId[id].hidden, true, `${word} ${id}`);
  }
  // A broken link never calls the server.
  const bad = await openPage({ hash: "#mnope", answer: portal() });
  assert.equal(bad.byId.msg.textContent, WORDS114.en.coNotFound);
  assert.equal(bad.fetchFn.calls.length, 0);
  // Offline, then back: Try again opens the page.
  let online = false;
  const flaky = await openPage({ answer: (url, init) => (online ? portal()(url, init) : new Error("offline")) });
  online = true;
  flaky.byId.retry.click();
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  assert.equal(flaky.byId.head.hidden, false);
  assert.equal(flaky.byId.msg.textContent, "");
});

test("a report that fails to load offers Try again and keeps the rest of the page", async () => {
  let ok = false;
  const { byId } = await openPage({ answer: portal({ report: () => (ok ? null : { status: 500, body: null }) }) });
  assert.equal(byId["report-msg"].textContent, WORDS114.en.coReportFail);
  assert.equal(byId["report-retry-row"].hidden, false);
  assert.equal(byId.trips.hidden, false);
  ok = true;
  byId["report-retry"].click();
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  assert.equal(byId["report-msg"].textContent, "");
  assert.equal(byId["report-body"].hidden, false);
});

test("the page reads in Telugu, Hindi, Tamil and Kannada with no English left on it", async () => {
  for (const lang of ["te", "hi", "ta", "kn"]) {
    const { byId } = await openPage({ answer: portal(), lang });
    for (const id of ["title", "trips-title", "slips-title", "bills-title", "report-title", "owed-label", "note"]) {
      assert.ok(byId[id].textContent && !/[A-Za-z]{3,}/.test(byId[id].textContent), `${lang} ${id}: ${byId[id].textContent}`);
    }
  }
  setLanguage("en");
});
