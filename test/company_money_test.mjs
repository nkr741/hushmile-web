// node --test test/  (Hushmile 1.1.6 company portal money pages)
import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { CM_ARB_KEYS, CM_LANGS, CM_STRINGS } from "../company-money-i18n.js";
import { askBody, askError, authOf, billView, carbonView, failText, file, fmt, istMs, monthLabel, monthOf, monthShift, num, pickLang, poView, post, requestView, roleWord, route, rupees, savedSession, sectionsFor, signed, signInError } from "../company-money.js";

const HEX = "0123456789abcdef0123456789abcdef";
const en = CM_STRINGS.en;
// The app's word files sit beside this page only in the app repo; the site keeps the same words without them.
const arbURL = (l) => new URL(`../../lib/l10n/app_${l}.arb`, import.meta.url);
const arb = (l) => (existsSync(arbURL(l)) ? JSON.parse(readFileSync(arbURL(l), "utf8")) : null);
const holes = (s) => [...String(s).matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort().join(",");

test("only a company link opens the page", () => {
  assert.deepEqual(route(`#m${HEX}`), { key: HEX });
  assert.deepEqual(route(`m${HEX.toUpperCase()}`), { key: HEX });
  for (const bad of ["", "#", `#m${HEX}0`, `#m${HEX.slice(1)}`, `#c${HEX}`, `#m${HEX.slice(0, 31)}g`, `#m${HEX}<script>`]) assert.equal(route(bad), null, bad);
});

test("a person's sign-in: kept in the tab until it ends, sections by role", () => {
  const NOW = Date.UTC(2027, 0, 10);
  const a = { session: HEX, agency: "Hill Travels", customer: "Acme", role: "finance", sees: ["slips", "sign", "invoices", "report", "pos", "tds"], expiresAt: NOW + 3600e3 };
  assert.deepEqual(savedSession(JSON.stringify(a), NOW), { session: HEX, customer: "Acme", role: "finance", sees: a.sees, expiresAt: a.expiresAt });
  assert.equal(savedSession(JSON.stringify({ ...a, expiresAt: NOW - 1 }), NOW), null, "ended");
  assert.equal(savedSession(JSON.stringify({ ...a, session: "x" }), NOW), null);
  assert.equal(savedSession("{", NOW), null);
  assert.equal(savedSession(null, NOW), null);
  // the link sees all; each role only what the server lets it read
  assert.deepEqual(sectionsFor({ key: HEX }), ["pos", "bill", "carbon", "ask"]);
  assert.deepEqual(sectionsFor(a), ["pos", "bill", "carbon"]);
  assert.deepEqual(sectionsFor({ ...a, role: "admin", sees: ["trips", "slips", "sign", "invoices", "report", "pos", "tds", "incidents", "compliance"] }), ["pos", "bill", "carbon", "ask"]);
  assert.deepEqual(sectionsFor({ ...a, role: "transport", sees: ["trips", "slips", "sign", "report", "incidents"] }), ["carbon", "ask"]);
  assert.deepEqual(sectionsFor({ ...a, role: "hr", sees: ["trips", "report"] }), ["carbon", "ask"]);
  assert.deepEqual(sectionsFor({ ...a, sees: [] }), []);
  // what each read sends
  assert.deepEqual(authOf({ key: HEX }), { key: HEX });
  assert.deepEqual(authOf(a), { session: HEX });
  for (const l of CM_LANGS) for (const r of ["admin", "transport", "security", "finance", "hr"]) assert.ok(roleWord(CM_STRINGS[l], r) && roleWord(CM_STRINGS[l], r) !== r, `${l}.${r}`);
  assert.equal(fmt(en.signedInAs, { customer: "Acme", role: roleWord(en, "finance") }), "Signed in: Acme · Finance");
});

test("sign-in errors read in plain words", () => {
  assert.equal(signInError(en, { status: 503, body: { error: "not_available" } }), en.noEmailSignIn);
  assert.equal(signInError(en, { status: 400, body: { error: "bad_email" } }), en.badEmail);
  assert.equal(signInError(en, { status: 401, body: { error: "code_expired" } }), en.badCode);
  assert.equal(signInError(en, { status: 401, body: { error: "code_locked" } }), en.badCode);
  assert.equal(signInError(en, { status: 429, body: { error: "too_soon" } }), en.tryAgain);
  assert.equal(signInError(en, { status: 0, body: {} }), en.offline);
  assert.equal(failText(en, { status: 401 }), en.signInAgain);
  assert.equal(failText(en, { status: 403 }), en.nothingForRole);
});

test("strings: five languages, same keys, the app's words kept in step with the arb files", () => {
  assert.deepEqual(CM_LANGS, ["en", "hi", "te", "ta", "kn"]);
  const keys = Object.keys(en).sort();
  for (const l of CM_LANGS) {
    const t = CM_STRINGS[l];
    assert.deepEqual(Object.keys(t).sort(), keys, l);
    for (const k of keys) {
      assert.ok(typeof t[k] === "string" && t[k].trim(), `${l}.${k} empty`);
      assert.equal(holes(t[k]), holes(en[k]), `${l}.${k} placeholders`);
      if (l !== "en" && !CM_ARB_KEYS.includes(k)) assert.notEqual(t[k], en[k], `${l}.${k} not translated`);
      assert.ok(!/real-time|live tracking/i.test(t[k]), `${l}.${k}`);
    }
    const a = arb(l);
    if (a) for (const k of CM_ARB_KEYS) assert.equal(t[k], a[`aiCorpMoney${k}`], `${l}.${k} differs from app_${l}.arb`);
  }
});

test("app strings fill in: placeholders and counts", () => {
  assert.equal(fmt(en.TripsN, { n: 1 }), "1 trip");
  assert.equal(fmt(en.TripsN, { n: 12 }), "12 trips");
  assert.equal(fmt(en.poUsed, { used: "₹8,000", amount: "₹10,000", pct: 80 }), "₹8,000 of ₹10,000 used (80%)");
  assert.equal(fmt("{a} and {b}", { a: 1 }), "1 and {b}");
  for (const l of CM_LANGS) {
    const t = CM_STRINGS[l];
    for (const n of [1, 3]) {
      for (const k of ["TripsN", "MissingFares", "FlagCount", "UnknownFuel", "PoAlertBanner"]) {
        const s = fmt(t[k], { n });
        assert.ok(s.includes(String(n)) && !s.includes("{") && !s.includes("plural"), `${l}.${k} ${n}: ${s}`);
      }
    }
  }
});

test("money, numbers, months and the trip time", () => {
  assert.equal(rupees(123456.5), "₹1,23,456.50");
  assert.equal(rupees(1200), "₹1,200");
  assert.equal(rupees(-50), "−₹50");
  assert.equal(signed(1200), "+₹1,200");
  assert.equal(signed(-1200), "−₹1,200");
  assert.equal(num(1234.56), "1,234.6");
  assert.equal(num(12), "12");
  assert.equal(monthOf(Date.UTC(2026, 11, 31, 19, 0)), "2027-01"); // 00:30 on 1 Jan in India
  assert.equal(monthShift("2027-01", -1), "2026-12");
  assert.equal(monthShift("2026-12", 1), "2027-01");
  assert.equal(monthLabel("2027-01", "en").replace(/\u00A0/g, " "), "Jan 2027");
  assert.equal(istMs("2027-01-21T09:30"), Date.UTC(2027, 0, 21, 4, 0));
  assert.ok(Number.isNaN(istMs("21/01/2027 9:30")));
});

const BILL = {
  month: "2027-01", total: 52000, prevTotal: 40000, change: 12000, trips: 20, prevTrips: 15, missingFares: 1,
  policy: { hoursOn: true, hoursFrom: 7, hoursTo: 21 },
  drivers: [
    { kind: "airport", trips: 6, prevTrips: 2, amount: 9000, prevAmount: 3000, change: 6000 },
    { kind: "charges", amount: 1500, prevAmount: 500, change: 1000 },
    { kind: "km_above_route", trips: 2, prevTrips: 0, km: 31.4, prevKm: 0, amount: 600, change: 600 },
    { kind: "other", trips: 12, prevTrips: 13, countOnly: true, change: 0 },
  ],
  flags: [
    { day: "2027-01-09", from: "Office", to: "Airport", rule: "hours", gpsKm: 41.2, plannedKm: 38, billedKm: 42, plannedFrom: "quote" },
    { day: "2027-01-16", from: "Office", to: "Plant", rule: "detour", pct: 34.4, limit: 20, gpsKm: 67, plannedKm: 50, billedKm: 67, plannedFrom: "usual" },
  ],
  flagTrips: 2,
};

test("the bill explained reads in plain words, with the GPS proof", () => {
  const v = billView(en, BILL, "en");
  assert.equal(v.sentence, "Spend went up by ₹12,000: ₹52,000 this month against ₹40,000 last month.");
  assert.equal(v.missing, "1 trip has no fare yet, so it is not in the total.");
  assert.deepEqual(v.drivers.map((d) => d.label), ["Airport runs", "Tolls, parking and permits", "Km above the planned route", "Other trips"]);
  assert.equal(v.drivers[0].counts, "This month 6 trips, ₹9,000 · last month 2 trips, ₹3,000");
  assert.equal(v.drivers[0].change, "+₹6,000");
  assert.equal(v.drivers[1].counts, "This month ₹1,500 · last month ₹500");
  assert.equal(v.drivers[2].counts, "This month 2 trips, 31.4 km · last month 0 trips, 0 km");
  assert.equal(v.drivers[3].change, "");
  assert.equal(v.drivers[3].note, en.CountOnly);
  assert.equal(v.flagLine, "2 trips are outside the company's travel rules.");
  assert.equal(v.flags[0].rule, "Outside the allowed hours (07:00 to 21:00)");
  assert.equal(v.flags[0].proof, "GPS 41.2 km · planned 38 km · billed 42 km");
  assert.equal(v.flags[0].plan, "Planned km: from the agreed quote");
  assert.equal(v.flags[1].rule, "GPS km 34% above the planned route (limit 20%)");
  assert.match(v.flags[0].head, /Office → Airport/);
  const down = billView(en, { ...BILL, change: -500, total: 100, prevTotal: 600, flags: [], flagTrips: 0, missingFares: 0 });
  assert.equal(down.sentence, "Spend went down by ₹500: ₹100 this month against ₹600 last month.");
  assert.equal(down.flagLine, en.NoFlags);
  assert.equal(down.missing, "");
  assert.equal(billView(en, { trips: 0, prevTrips: 0, change: 0, total: 0 }).empty, true);
  for (const l of CM_LANGS) {
    const w = billView(CM_STRINGS[l], BILL, l);
    for (const s of [w.sentence, w.missing, w.flagLine, ...w.drivers.flatMap((d) => [d.label, d.counts]), ...w.flags.flatMap((f) => [f.rule, f.proof, f.plan])]) assert.ok(s && !s.includes("{"), `${l}: ${s}`);
  }
});

test("CO₂: by cost centre and fuel, factors with sources or marked as changed or to check", () => {
  const c = {
    trips: 20, km: 812.5, kg: 140.21, kgPerSeat: 2.4, unknownTrips: 3,
    byCostCentre: [{ name: "Finance", trips: 12, km: 500, kg: 90 }, { name: "-", trips: 8, km: 312.5, kg: 50.21 }],
    byFuel: [{ name: "diesel", trips: 17, km: 700, kg: 120 }, { name: "unknown", trips: 3, km: 112.5, kg: 20.21 }],
    factors: [
      { key: "diesel", value: 0.1501, default: 0.1501, source: "India GHG Program 2015", check: false, changed: false },
      { key: "cng", value: 0.11, default: 0.11, source: "typical figure", check: true, changed: false },
      { key: "petrol", value: 0.13, default: 0.1405, source: "India GHG Program 2015", check: false, changed: true },
    ],
  };
  const v = carbonView(en, c);
  assert.equal(v.total, "140.2 kg CO₂");
  assert.equal(v.sub, "20 trips · 812.5 km · 2.4 kg per employee seat");
  assert.match(v.unknown, /^3 trips' vehicles have no fuel type saved/);
  assert.deepEqual(v.centres.map((x) => x.name), ["Finance", "No cost centre"]);
  assert.equal(v.centres[0].line, "12 trips · 500 km");
  assert.deepEqual(v.fuels.map((x) => x.name), ["Diesel car", "Fuel type not saved (counted as diesel)"]);
  assert.deepEqual(v.factors.map((f) => [f.name, f.value, f.note, f.source]), [
    ["Diesel car, kg per km", "0.1501", "", "India GHG Program 2015"],
    ["Gas car, kg per km", "0.11", "Default to check", "typical figure"],
    ["Petrol car, kg per km", "0.13", "Set by your office (default 0.1405)", ""],
  ]);
});

test("purchase orders (the agency's own POs): used against the amount, left or over, the alert", () => {
  const p = { po: "PO-77", amount: 100000, used: 82000, left: 18000, pct: 82, trips: 41, state: "ok", alert: "used80", from: "2026-10-01", to: "2027-03-31" };
  const v = poView(en, p, "en");
  assert.equal(v.title, "PO number: PO-77");
  assert.equal(v.state, "80% used");
  assert.equal(v.tone, "warn");
  assert.equal(v.alert, true);
  assert.equal(v.used, "₹82,000 of ₹1,00,000 used (82%)");
  assert.equal(v.left, "₹18,000 left");
  assert.equal(v.trips, "41 trips");
  assert.match(v.dates, /2026 to .*2027/);
  const over = poView(en, { ...p, used: 105000, left: -5000, pct: 105, state: "over", alert: "used_up" });
  assert.equal(over.left, "₹5,000 over the PO");
  assert.equal(over.state, "Used up");
  assert.equal(over.tone, "warn");
  assert.equal(poView(en, { ...p, state: "expired", alert: "ended" }).state, "Ended");
  const fine = poView(en, { ...p, pct: 20, alert: "" });
  assert.deepEqual([fine.state, fine.tone, fine.alert], ["In use", "good", false]);
  assert.deepEqual([poView(en, { ...p, state: "expired", alert: "" }).state, poView(en, { ...p, state: "expired", alert: "" }).tone], ["Ended", "quiet"]);
  for (const l of CM_LANGS) for (const s of Object.values(poView(CM_STRINGS[l], over, l))) assert.ok(typeof s === "boolean" || (s && !s.includes("{")), `${l}: ${s}`);
});

test("trip requests: state, reason, decline reason; no names to show", () => {
  const v = requestView(en, { state: "declined", from: "Office", to: "Airport", departBy: Date.UTC(2027, 0, 21, 4, 0), reason: "Client visit", declineReason: "Use the shuttle" }, "en");
  assert.equal(v.state, "Declined");
  assert.equal(v.tone, "warn");
  assert.equal(v.decline, "Reason: Use the shuttle");
  assert.match(v.head.replace(/\u00A0/g, " "), /21 Jan 2027, 9:30 am · Office → Airport/);
  assert.equal(requestView(en, { state: "pending", declineReason: "x" }).decline, "");
  assert.equal(requestView(en, { state: "booked" }).tone, "good");
});

test("errors read in plain words", () => {
  assert.equal(failText(en, { status: 0 }), en.offline);
  assert.equal(failText(en, { status: 429 }), en.busy);
  assert.equal(failText(en, { status: 410 }), en.offLink);
  assert.equal(failText(en, { status: 404 }), en.badLink);
  assert.equal(failText(en, { status: 500 }), en.tryAgain);
  assert.equal(askError(en, { status: 400, body: { error: "bad_employee" } }), en.badEmployee);
  assert.equal(askError(en, { status: 400, body: { error: "bad_request" } }), en.BadRequest);
  assert.equal(askError(en, { status: 429, body: { error: "too_many" } }), en.TooManyOpen);
  assert.equal(askError(en, { status: 429, body: { error: "rate_limited" } }), en.busy);
});

test("the trip request form sends the code, last 4 digits and India time", () => {
  const f = { empCode: " E100 ", phoneLast4: "98765 43210", from: "Office", to: "Airport", when: "2027-01-21T09:30", reason: " Client visit " };
  const want = { empCode: "E100", phoneLast4: "3210", from: "Office", to: "Airport", departBy: Date.UTC(2027, 0, 21, 4, 0), reason: "Client visit" };
  assert.deepEqual(askBody({ key: HEX }, f), { key: HEX, ...want });
  assert.deepEqual(askBody({ session: HEX }, f), { session: HEX, ...want }, "a signed-in person asks the same way");
  assert.equal(askBody({ key: HEX }, { empCode: "", from: "Office", to: "Airport", when: "2027-01-21T09:30" }), null);
  assert.equal(askBody({ key: HEX }, { empCode: "E1", from: "O", to: "Airport", when: "2027-01-21T09:30" }), null);
  assert.equal(askBody({ key: HEX }, { empCode: "E1", from: "Office", to: "Airport", when: "" }), null);
});

test("reads go to the API as POST with the key; files come back as a blob", async () => {
  const seen = [];
  const fake = async (url, init) => { seen.push([url, init.method, JSON.parse(init.body)]); return { status: 200, json: async () => ({ pos: [] }), blob: async () => "PDF" }; };
  assert.deepEqual(await post("/client/company/po", { key: HEX }, fake), { status: 200, body: { pos: [] } });
  assert.deepEqual(await file("/client/company/carbon/csv", { key: HEX, month: "2027-01" }, fake), { status: 200, blob: "PDF" });
  assert.deepEqual(seen, [["https://api.hushmile.com/v1/client/company/po", "POST", { key: HEX }], ["https://api.hushmile.com/v1/client/company/carbon/csv", "POST", { key: HEX, month: "2027-01" }]]);
  const down = async () => { throw new Error("offline"); };
  assert.deepEqual(await post("/client/company/po", {}, down), { status: 0, body: {} });
  assert.deepEqual(await file("/client/company/bill/pdf", {}, down), { status: 0, blob: null });
  const gone = async () => ({ status: 410, json: async () => ({ error: "off" }), blob: async () => "x" });
  assert.deepEqual(await file("/client/company/bill/pdf", {}, gone), { status: 410, blob: null });
});

test("language: saved choice, then the browser's, then English", () => {
  assert.equal(pickLang("ta", ["hi-IN"]), "ta");
  assert.equal(pickLang(null, ["fr-FR", "kn-IN"]), "kn");
  assert.equal(pickLang("xx", []), "en");
});

test("the page: strict CSP, the API only, one module script", () => {
  const html = readFileSync(new URL("../company-money.html", import.meta.url), "utf8");
  assert.match(html, /connect-src https:\/\/api\.hushmile\.com;/);
  assert.match(html, /default-src 'none'/);
  assert.match(html, /<script type="module" src="\.\/company-money\.js"><\/script>/);
  assert.equal((html.match(/<script/g) || []).length, 1);
  const js = readFileSync(new URL("../company-money.js", import.meta.url), "utf8");
  assert.ok(!/innerHTML|eval\(|new Function/.test(js));
  assert.ok(!/wa\.me|mailto:|sendMessage/.test(js), "nothing is sent from the portal");
});

test("trip request rejects impossible calendar dates and times instead of rolling over", () => {
  const form = { empCode: "TEST", from: "Office", to: "Airport" };
  for (const when of ["2027-02-29T09:30", "2027-02-30T09:30", "2027-04-31T12:00", "2027-13-01T09:30", "2027-01-00T09:30", "2027-01-21T24:00", "2027-01-21T25:00", "2027-01-21T09:60"]) {
    assert.ok(Number.isNaN(istMs(when)), when);
    assert.equal(askBody({ key: HEX }, { ...form, when }), null, when);
  }
  for (const [when, expected] of [
    ["2028-02-29T09:30", Date.UTC(2028, 1, 29, 4, 0)],
    ["2027-02-28T23:59", Date.UTC(2027, 1, 28, 18, 29)],
    ["2027-01-01T00:00", Date.UTC(2026, 11, 31, 18, 30)],
  ]) {
    assert.equal(istMs(when), expected, when);
    assert.equal(askBody({ key: HEX }, { ...form, when }).departBy, expected);
  }
});
