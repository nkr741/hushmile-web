// Hushmile 1.1.6 company portal money pages (watch.hushmile.com/company-money.html).
// Two ways in, the same as the corporate portal:
//   - the standing company link (#m + 32 hex): every section
//   - a person's sign-in (work email + emailed code, /client/company/signin): the
//     sections their role at the company sees (POs: finance; bill: finance; CO₂: every
//     role; trip requests: admin, transport, security, HR). Admin sees all.
// Sections:
//   - purchase orders (the agency's Phase 1 POs): used against the amount, an alert at 80%
//     used, when one is used up and when one has ended
//   - the bill explained: why this month's spend changed, and trips outside the travel rules (GPS proof)
//   - CO₂ by cost centre and fuel, with the factors and their sources; PDF and CSV
//   - an employee asks for an extra trip (employee code + last 4 digits of their mobile); the
//     travel office sends the manager's approval link by hand, nothing is sent from here
// No driver phone numbers, no employee names, no booking ids: the server leaves them out.
// The pure rules below are exported for the tests (test/company_money_test.mjs).
import { CM_LANGS, CM_STRINGS } from "./company-money-i18n.js";
import { FILE_MS, busyWhile, retryWhenOffline, withDeadline } from "./net1214.js";

export const API = "https://api.hushmile.com/v1";
const IST_MS = 330 * 60 * 1000;

/** The company key of a portal link (#m + 32 hex), or null. */
export function route(hash) {
  const m = /^m([0-9a-fA-F]{32})$/.exec(String(hash || "").replace(/^#/, ""));
  return m ? { key: m[1].toLowerCase() } : null;
}

/** The way back to the company page: with the company link's key, plain for a signed-in person (same tab, same sign-in). */
export function companyPageLink(r) { return r && r.key ? `./company.html#m${r.key}` : "./company.html"; }

export const SESSION_STORE = "hushmile-company-session";
const SESSION_SHAPE = /^[0-9a-f]{32}$/;

/** A sign-in kept in this tab ({session, customer, role, sees, expiresAt}), or null when gone or ended. */
export function savedSession(raw, now = Date.now()) {
  let s;
  try { s = JSON.parse(String(raw || "")); } catch { return null; }
  if (!s || !SESSION_SHAPE.test(String(s.session || "")) || !(Number(s.expiresAt) > now)) return null;
  return { session: s.session, customer: String(s.customer || ""), role: String(s.role || ""), sees: Array.isArray(s.sees) ? s.sees.map(String) : [], expiresAt: Number(s.expiresAt) };
}

/** What a read sends to prove who is asking: the company link's key or the sign-in. */
export function authOf(r) { return r && r.key ? { key: r.key } : { session: r ? r.session : "" }; }

// The section each page part reads, as the server checks it (corpRoleSees).
const SECTION_NEEDS = [["pos", "pos"], ["bill", "invoices"], ["carbon", "report"], ["ask", "trips"]];

/** The page parts this way in may see: all for the company link, by role for a sign-in. */
export function sectionsFor(r) {
  if (r && r.key) return SECTION_NEEDS.map(([id]) => id);
  const sees = new Set((r && r.sees) || []);
  return SECTION_NEEDS.filter(([, need]) => sees.has(need)).map(([id]) => id);
}

const ROLES = { admin: "roleAdmin", transport: "roleTransport", security: "roleSecurity", finance: "roleFinance", hr: "roleHr" };
export function roleWord(t, role) { return t[ROLES[role]] || String(role || ""); }

function closeOf(s, open) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}" && --depth === 0) return i;
  }
  return s.length - 1;
}

function plural(name, body, args) {
  const n = Number(args[name]);
  const cases = {};
  const re = /\s*(=\d+|[a-z]+)\s*\{/g;
  let m;
  while ((m = re.exec(body))) {
    const open = m.index + m[0].length - 1, close = closeOf(body, open);
    cases[m[1]] = body.slice(open + 1, close);
    re.lastIndex = close + 1;
  }
  const pick = cases[`=${n}`] ?? cases.other ?? "";
  return fmt(pick, args);
}

/** Fills an app string: {name} placeholders and {n, plural, =1{…} other{…}}. */
export function fmt(s, args = {}) {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== "{") { out += s[i]; continue; }
    const end = closeOf(s, i), inner = s.slice(i + 1, end);
    const p = /^\s*(\w+)\s*,\s*plural\s*,([\s\S]*)$/.exec(inner);
    if (p) out += plural(p[1], p[2], args);
    else out += Object.hasOwn(args, inner.trim()) ? String(args[inner.trim()]) : `{${inner}}`;
    i = end;
  }
  return out;
}

/** ₹ with Indian grouping; paise only when there are any. */
export function rupees(v) {
  const x = Number(v || 0);
  const s = "₹" + Math.abs(x).toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(x) ? 0 : 2, maximumFractionDigits: 2 });
  return x < 0 ? "−" + s : s;
}
/** "+₹1,200" / "−₹1,200". */
export function signed(v) { const x = Number(v || 0); return x < 0 ? rupees(x) : "+" + rupees(x); }
/** Indian grouping, up to one decimal. */
export function num(v, decimals = 1) { return Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: decimals }); }

/** "2027-01" of a time, in India time. */
export function monthOf(ms) { return new Date(ms + IST_MS).toISOString().slice(0, 7); }
/** The month d months away ("2027-01", -1 → "2026-12"). */
export function monthShift(month, d) {
  const [y, m] = month.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + d, 1));
  return t.toISOString().slice(0, 7);
}
const locale = (lang) => (lang === "en" ? "en-IN" : `${lang}-IN`);
export function monthLabel(month, lang) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(locale(lang), { month: "long", year: "numeric", timeZone: "UTC" });
}
export function dayLabel(day, lang) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ""))) return String(day || "");
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(locale(lang), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
export function whenLabel(ms, lang) {
  return new Date(ms).toLocaleString(locale(lang), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}
const hour = (h) => `${String(Number(h || 0)).padStart(2, "0")}:00`;

/** A date-time field ("2027-01-21T09:30") as India time, in ms; NaN if not one. */
export function istMs(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(value || ""));
  if (!m) return NaN;
  // Date.UTC normalizes impossible calendar dates and clock values. Reject
  // those rather than silently requesting a trip on a different day or time.
  const wall = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  if (wall.toISOString().slice(0, 16) !== m[0]) return NaN;
  return wall.getTime() - IST_MS;
}

// ---- Views (strings only; the page draws them) -------------------------------------

const DRIVERS = { airport: "DrvAirport", night: "DrvNight", weekend: "DrvWeekend", other: "DrvOther", charges: "DrvCharges", monthly: "DrvMonthly", extra_km: "DrvExtraKm", extra_hours: "DrvExtraHours", km_above_route: "DrvKmAbove", waiting: "DrvWaiting" };
const MONEY_KINDS = new Set(["charges", "monthly", "extra_km", "extra_hours"]);

export function driverCounts(t, d) {
  const trips = (n) => fmt(t.TripsN, { n: Number(n || 0) });
  const km = (v) => fmt(t.KmText, { km: num(v) });
  if (MONEY_KINDS.has(d.kind)) return fmt(t.DrvCounts, { now: rupees(d.amount), was: rupees(d.prevAmount) });
  if (d.kind === "km_above_route") return fmt(t.DrvCounts, { now: `${trips(d.trips)}, ${km(d.km)}`, was: `${trips(d.prevTrips)}, ${km(d.prevKm)}` });
  if (d.kind === "waiting") return fmt(t.DrvCounts, { now: fmt(t.MinText, { min: num(d.minutes, 0) }), was: fmt(t.MinText, { min: num(d.prevMinutes, 0) }) });
  if (d.countOnly) return fmt(t.DrvCounts, { now: trips(d.trips), was: trips(d.prevTrips) });
  return fmt(t.DrvCounts, { now: `${trips(d.trips)}, ${rupees(d.amount)}`, was: `${trips(d.prevTrips)}, ${rupees(d.prevAmount)}` });
}

export function ruleText(t, f, policy = {}) {
  switch (f.rule) {
    case "weekend": return t.RuleWeekend;
    case "hours": return fmt(t.RuleHours, { from: hour(policy.hoursFrom), to: hour(policy.hoursTo) });
    case "detour": return fmt(t.RuleDetour, { pct: Math.round(Number(f.pct || 0)), limit: Math.round(Number(f.limit || 0)) });
    case "km_over": return fmt(t.RuleKmOver, { km: num(f.extraKm), limit: Math.round(Number(f.limit || 0)) });
    default: return String(f.rule || "");
  }
}

export function planFrom(t, how) {
  const w = { office: t.PlanOffice, quote: t.PlanQuote, usual: t.PlanUsual }[how];
  return w ? fmt(t.PlanFrom, { how: w }) : "";
}

/** The explained bill: the sentence, what changed, and the flagged trips. */
export function billView(t, b, lang = "en") {
  const change = Number(b.change || 0);
  const sentence = change > 0 ? fmt(t.SumUp, { amount: rupees(change), now: rupees(b.total), was: rupees(b.prevTotal) })
    : change < 0 ? fmt(t.SumDown, { amount: rupees(-change), now: rupees(b.total), was: rupees(b.prevTotal) })
      : fmt(t.SumSame, { now: rupees(b.total) });
  const drivers = (b.drivers || []).map((d) => ({
    kind: d.kind,
    label: t[DRIVERS[d.kind]] || d.kind,
    counts: driverCounts(t, d),
    change: d.countOnly || !Number(d.change || 0) ? "" : signed(d.change),
    note: d.countOnly ? t.CountOnly : "",
  }));
  const flags = (b.flags || []).map((f) => ({
    head: `${dayLabel(f.day, lang)} · ${f.from || ""} → ${f.to || ""}`,
    rule: ruleText(t, f, b.policy || {}),
    proof: fmt(t.GpsProof, { gps: num(f.gpsKm), plan: num(f.plannedKm), billed: num(f.billedKm) }),
    plan: planFrom(t, f.plannedFrom),
  }));
  const flagTrips = Number(b.flagTrips || flags.length);
  return {
    sentence,
    empty: !Number(b.trips || 0) && !Number(b.prevTrips || 0),
    missing: Number(b.missingFares || 0) ? fmt(t.MissingFares, { n: Number(b.missingFares) }) : "",
    drivers,
    flagLine: flagTrips ? fmt(t.FlagCount, { n: flagTrips }) : t.NoFlags,
    flags,
  };
}

const FUELS = { petrol: "FuelPetrol", petrol_large: "FuelPetrolLarge", diesel: "FuelDiesel", diesel_large: "FuelDieselLarge", cng: "FuelCng", hybrid: "FuelHybrid", ev: "FuelEv", unknown: "FuelUnknown" };
const FACTORS = { petrol: "FacPetrol", petrol_large: "FacPetrolLarge", diesel: "FacDiesel", diesel_large: "FacDieselLarge", cng: "FacCng", hybrid: "FacHybrid", grid: "FacGrid", ev_kwh: "FacEvKwh" };
const factorText = (v) => Number(v || 0).toFixed(4).replace(/0+$/, "").replace(/\.$/, "");

/** The CO₂ month: total, by cost centre, by fuel, and the factors with their sources. */
export function carbonView(t, c) {
  const line = (l) => fmt(t.CentreLine, { trips: fmt(t.TripsN, { n: Number(l.trips || 0) }), km: num(l.km) });
  return {
    total: fmt(t.Kg, { kg: num(c.kg) }),
    sub: [fmt(t.TripsN, { n: Number(c.trips || 0) }), fmt(t.KmText, { km: num(c.km) }), Number(c.kgPerSeat || 0) ? fmt(t.KgPerSeat, { kg: num(c.kgPerSeat, 2) }) : ""].filter(Boolean).join(" · "),
    unknown: Number(c.unknownTrips || 0) ? fmt(t.UnknownFuel, { n: Number(c.unknownTrips) }) : "",
    centres: (c.byCostCentre || []).map((l) => ({ name: !l.name || l.name === "-" ? t.NoCentre : l.name, line: line(l), kg: fmt(t.Kg, { kg: num(l.kg) }) })),
    fuels: (c.byFuel || []).map((l) => ({ name: t[FUELS[l.name]] || l.name, line: line(l), kg: fmt(t.Kg, { kg: num(l.kg) }) })),
    factors: (c.factors || []).map((f) => ({
      name: t[FACTORS[f.key]] || f.key,
      value: factorText(f.value),
      note: f.changed ? fmt(t.FactorChanged, { value: factorText(f.default) }) : f.check ? t.FactorCheck : "",
      source: f.changed ? "" : String(f.source || ""),
    })),
  };
}

// The alert first (80% used, used up, ended), else the agency's own PO state (ok | low | over | expired).
const PO_ALERTS = { used80: ["PoWarn", "warn"], used_up: ["PoExceeded", "bad"], ended: ["PoExpired", "bad"] };
const PO_STATES = { ok: ["poOk", "good"], low: ["PoWarn", "warn"], over: ["PoExceeded", "bad"], expired: ["PoExpired", "quiet"] };

/** One purchase order: state, used against the amount, what is left or over. */
export function poView(t, p, lang = "en") {
  const [key, tone] = PO_ALERTS[p.alert] || PO_STATES[p.state] || ["poOk", "quiet"];
  const left = Number(p.left || 0);
  return {
    title: `${t.poNumber}: ${p.po || ""}`,
    state: t[key],
    tone,
    alert: Boolean(PO_ALERTS[p.alert]),
    used: fmt(t.poUsed, { used: rupees(p.used), amount: rupees(p.amount), pct: Math.round(Number(p.pct || 0)) }),
    left: left < 0 ? fmt(t.poOver, { over: rupees(-left) }) : fmt(t.poLeft, { left: rupees(left) }),
    dates: fmt(t.poDates, { from: dayLabel(p.from, lang), to: dayLabel(p.to, lang) }),
    trips: fmt(t.TripsN, { n: Number(p.trips || 0) }),
  };
}

const REQ_STATES = { pending: ["StPending", "warn"], approved: ["StApproved", "good"], declined: ["StDeclined", "bad"], expired: ["StExpired", "quiet"], cancelled: ["StCancelled", "quiet"], booked: ["StBooked", "good"] };

/** One trip request as the company sees it (no names: the server leaves them out). */
export function requestView(t, r, lang = "en") {
  const [key, tone] = REQ_STATES[r.state] || ["StPending", "quiet"];
  return {
    head: `${whenLabel(Number(r.departBy || 0), lang)} · ${r.from || ""} → ${r.to || ""}`,
    state: t[key],
    tone,
    reason: r.reason || "",
    decline: r.state === "declined" && r.declineReason ? fmt(t.DeclineWhy, { reason: r.declineReason }) : "",
  };
}

/** What a failed portal read says. */
export function failText(t, res) {
  if (res.status === 0) return t.offline;
  if (res.status === 401) return t.signInAgain;
  if (res.status === 403) return t.nothingForRole;
  if (res.status === 429) return t.busy;
  if (res.status === 410) return t.offLink;
  if (res.status === 404) return t.badLink;
  return t.tryAgain;
}

/** What a refused trip request says. */
export function askError(t, res) {
  const code = res.body && res.body.error;
  if (code === "bad_employee") return t.badEmployee;
  if (code === "bad_request") return t.BadRequest;
  if (code === "too_many") return t.TooManyOpen;
  return failText(t, res);
}

/** What a refused email sign-in says. */
export function signInError(t, res) {
  const code = res.body && res.body.error;
  if (res.status === 503 || code === "not_available") return t.noEmailSignIn;
  if (code === "bad_email") return t.badEmail;
  if (code === "code_expired" || code === "code_locked") return t.badCode;
  if (code === "too_soon") return t.tryAgain;
  return failText(t, res);
}

/** The trip request body from the form's fields; null when a field is missing. */
export function askBody(auth, f) {
  const departBy = istMs(f.when);
  const body = { ...auth, empCode: String(f.empCode || "").trim(), phoneLast4: String(f.phoneLast4 || "").replace(/\D/g, "").slice(-4), from: String(f.from || "").trim(), to: String(f.to || "").trim(), departBy, reason: String(f.reason || "").trim().slice(0, 200) };
  if (!body.empCode || body.from.length < 2 || body.to.length < 2 || !Number.isFinite(departBy)) return null;
  return body;
}

export function pickLang(saved, prefs) {
  if (CM_LANGS.includes(saved)) return saved;
  for (const p of prefs || []) {
    const c = String(p || "").slice(0, 2).toLowerCase();
    if (CM_LANGS.includes(c)) return c;
  }
  return "en";
}

export async function post(path, body, fetchFn = globalThis.fetch) {
  try {
    const res = await fetchFn(`${API}${path}`, withDeadline({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
    let json = null;
    try { json = await res.json(); } catch {}
    return { status: res.status, body: json || {} };
  } catch {
    return { status: 0, body: {} };
  }
}

/** A PDF or CSV of the month, as a Blob (null when it could not be had). */
export async function file(path, body, fetchFn = globalThis.fetch) {
  try {
    const res = await fetchFn(`${API}${path}`, withDeadline({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, FILE_MS));
    return { status: res.status, blob: res.status === 200 ? await res.blob() : null };
  } catch {
    return { status: 0, blob: null };
  }
}

// ---- Page (browser only) ------------------------------------------------------------

if (typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") e.className = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const kid of kids) if (kid != null && kid !== "") e.append(kid);
    return e;
  };
  let lang = pickLang((() => { try { return localStorage.getItem("hushmile-lang"); } catch { return null; } })(), navigator.languages || [navigator.language]);
  let t = CM_STRINGS[lang];
  let month = monthOf(Date.now());
  const say = (box, text, tone = "quiet") => box.replaceChildren(el("p", { class: `small ${tone}`, role: tone === "bad" ? "alert" : "status" }, text));
  const sections = {};
  const store = {
    get() { try { return savedSession(sessionStorage.getItem(SESSION_STORE)); } catch { return null; } },
    set(a) { try { sessionStorage.setItem(SESSION_STORE, JSON.stringify(a)); } catch {} },
    clear() { try { sessionStorage.removeItem(SESSION_STORE); } catch {} },
  };
  // A sign-in that has ended: forget it and ask again.
  const ended = (res) => {
    if (res.status !== 401 || route(location.hash)) return false;
    store.clear();
    signIn(t.signInAgain);
    return true;
  };

  function langPicker() {
    const sel = $("lang");
    sel.setAttribute("aria-label", t.language);
    sel.replaceChildren(...CM_LANGS.map((c) => el("option", { value: c }, { en: "English", hi: "हिन्दी", te: "తెలుగు", ta: "தமிழ்", kn: "ಕನ್ನಡ" }[c])));
    sel.value = lang;
    sel.onchange = () => { lang = sel.value; t = CM_STRINGS[lang]; try { localStorage.setItem("hushmile-lang", lang); } catch {} document.documentElement.lang = lang; run(); };
    document.documentElement.lang = lang;
  }

  async function download(r, path, name, note) {
    note.textContent = "";
    const got = await file(path, { ...authOf(r), month });
    if (ended(got)) return;
    if (!got.blob) { note.textContent = got.status === 429 || got.status === 410 ? failText(t, got) : t.NoFile; return; }
    const url = URL.createObjectURL(got.blob);
    const a = el("a", { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function pos(r) {
    const box = sections.pos;
    say(box, t.loading);
    const res = await post("/client/company/po", authOf(r));
    if (ended(res)) return;
    if (res.status !== 200) { say(box, failText(t, res), "bad"); retryWhenOffline(res.status, box.firstChild, () => pos(r)); return; }
    const list = res.body.pos || [];
    if (!list.length) return say(box, t.poNone);
    const parts = [];
    if (res.body.alerts) parts.push(el("p", { class: "small warn", role: "alert" }, fmt(t.PoAlertBanner, { n: Number(res.body.alerts) })));
    for (const p of list) {
      const v = poView(t, p, lang);
      parts.push(el("div", { class: `card ${v.tone}` }, el("h3", {}, v.title), el("p", { class: "big" }, v.state), el("p", {}, v.used), el("p", {}, v.left), el("p", { class: "small" }, `${v.dates} · ${v.trips}`)));
    }
    box.replaceChildren(...parts);
  }

  async function bill(r) {
    const box = sections.bill;
    say(box, t.loading);
    const asked = month;
    const res = await post("/client/company/bill", { ...authOf(r), month });
    if (asked !== month || ended(res)) return;
    if (res.status !== 200) { say(box, failText(t, res), "bad"); retryWhenOffline(res.status, box.firstChild, () => bill(r)); return; }
    const v = billView(t, res.body, lang);
    const note = el("p", { class: "small bad", role: "status" });
    if (v.empty) return say(box, t.NoTrips);
    box.replaceChildren(
      el("p", { class: "big" }, v.sentence),
      v.missing ? el("p", { class: "small warn" }, v.missing) : null,
      el("h3", {}, t.Why),
      el("ul", { class: "list" }, ...v.drivers.map((d) => el("li", {}, el("b", {}, d.label), el("span", { class: "small" }, ` ${d.counts}`), d.change ? el("span", { class: "chg" }, ` ${d.change}`) : null, d.note ? el("div", { class: "small" }, d.note) : null))),
      el("h3", {}, t.FlagsTitle),
      el("p", { class: v.flags.length ? "warn" : "good" }, v.flagLine),
      ...v.flags.map((f) => el("div", { class: "card warn" }, el("p", {}, el("b", {}, f.head)), el("p", {}, f.rule), el("p", { class: "small" }, f.proof), f.plan ? el("p", { class: "small" }, f.plan) : null)),
      el("div", { class: "links" }, el("button", { type: "button", onclick: () => download(r, "/client/company/bill/pdf", `bill-explained-${month}.pdf`, note) }, t.downloadPdf)),
      note,
    );
  }

  async function carbon(r) {
    const box = sections.carbon;
    say(box, t.loading);
    const asked = month;
    const res = await post("/client/company/carbon", { ...authOf(r), month });
    if (asked !== month || ended(res)) return;
    if (res.status !== 200) { say(box, failText(t, res), "bad"); retryWhenOffline(res.status, box.firstChild, () => carbon(r)); return; }
    if (!Number(res.body.trips || 0)) return say(box, t.NoTrips);
    const v = carbonView(t, res.body);
    const note = el("p", { class: "small bad", role: "status" });
    const rows = (list) => el("ul", { class: "list" }, ...list.map((l) => el("li", {}, el("b", {}, l.name), el("span", { class: "small" }, ` ${l.line}`), el("span", { class: "chg" }, ` ${l.kg}`))));
    box.replaceChildren(
      el("p", { class: "small" }, t.CarbonLead),
      el("p", { class: "big" }, v.total), el("p", { class: "small" }, v.sub),
      v.unknown ? el("p", { class: "small warn" }, v.unknown) : null,
      el("h3", {}, t.ByCentre), rows(v.centres),
      el("h3", {}, t.ByFuel), rows(v.fuels),
      el("h3", {}, t.Factors),
      el("ul", { class: "list" }, ...v.factors.map((f) => el("li", {}, el("b", {}, f.name), ` ${f.value}`, f.note ? el("div", { class: "small warn" }, f.note) : null, f.source ? el("div", { class: "small" }, f.source) : null))),
      el("div", { class: "links" },
        el("button", { type: "button", onclick: () => download(r, "/client/company/carbon/pdf", `co2-${month}.pdf`, note) }, t.downloadPdf),
        el("button", { type: "button", onclick: () => download(r, "/client/company/carbon/csv", `co2-${month}.csv`, note) }, t.downloadCsv)),
      note,
    );
  }

  async function requests(r, box) {
    const res = await post("/client/company/requests", authOf(r));
    if (ended(res)) return;
    if (res.status !== 200) { say(box, failText(t, res), "bad"); retryWhenOffline(res.status, box.firstChild, () => requests(r, box)); return; }
    const list = res.body.requests || [];
    if (!list.length) return say(box, t.ReqNone);
    box.replaceChildren(...list.map((q) => {
      const v = requestView(t, q, lang);
      return el("div", { class: `card ${v.tone}` }, el("p", {}, el("b", {}, v.head)), el("p", { class: "big" }, v.state), v.reason ? el("p", { class: "small" }, v.reason) : null, v.decline ? el("p", { class: "small" }, v.decline) : null);
    }));
  }

  function ask(r) {
    const box = sections.ask;
    const field = (name, label, attrs = {}) => { const i = el("input", { id: `ask-${name}`, name, ...attrs }); return [el("label", { for: `ask-${name}` }, label), i]; };
    const note = el("p", { class: "small", "aria-live": "polite" });
    const list = el("div");
    const form = el("form", { class: "ask", onsubmit: (e) => {
      e.preventDefault();
      return busyWhile(e.submitter || form.querySelector("[type=submit]"), async () => {
      const f = Object.fromEntries(new FormData(form).entries());
      const body = askBody(authOf(r), f);
      if (!body) { note.className = "small bad"; note.textContent = t.BadRequest; return; }
      const res = await post("/client/company/request", body);
      if (ended(res)) return;
      if (res.status === 200) {
        note.className = "small good";
        note.textContent = res.body.state === "approved" ? t.askSentApproved : t.askSentPending;
        for (const k of ["from", "to", "when", "reason"]) form.elements[k].value = "";
        return requests(r, list);
      }
      note.className = "small bad"; note.textContent = askError(t, res);
      });
    } },
      ...field("empCode", t.empCode, { autocomplete: "off", maxlength: "40", required: "" }),
      ...field("phoneLast4", t.phoneLast4, { inputmode: "numeric", maxlength: "4", autocomplete: "off" }),
      ...field("from", t.From, { maxlength: "120", required: "" }),
      ...field("to", t.To, { maxlength: "120", required: "" }),
      ...field("when", t.When, { type: "datetime-local", required: "" }),
      ...field("reason", t.Reason, { maxlength: "200" }),
      el("button", { type: "submit" }, t.askSend), note);
    box.replaceChildren(el("p", { class: "small" }, t.askLead), form, el("h3", {}, t.recent), list);
    say(list, t.loading);
    requests(r, list);
  }

  function monthBar(r, show) {
    if (!show.includes("bill") && !show.includes("carbon")) return $("month").replaceChildren();
    const go = (d) => { month = monthShift(month, d); if (show.includes("bill")) bill(r); if (show.includes("carbon")) carbon(r); monthBar(r, show); };
    const next = el("button", { type: "button", class: "chip", "aria-label": t.NextMonth, onclick: () => go(1) }, "›");
    next.disabled = month >= monthOf(Date.now());
    $("month").replaceChildren(el("button", { type: "button", class: "chip", "aria-label": t.PrevMonth, onclick: () => go(-1) }, "‹"), el("strong", { class: "month" }, monthLabel(month, lang)), next);
  }

  // Sign in with a work email: the code comes by email; one sign-in for each company the person is listed at.
  function signIn(note = "") {
    $("month").replaceChildren();
    $("who").replaceChildren();
    const out = $("out");
    const msg = el("p", { class: note ? "small bad" : "small", "aria-live": "polite" }, note);
    const email = el("input", { id: "si-email", name: "email", type: "email", autocomplete: "email", maxlength: "120", required: "" });
    const code = el("input", { id: "si-code", name: "code", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6" });
    const codePart = el("div", { class: "ask", hidden: "" }, el("label", { for: "si-code" }, t.code), code, el("button", { type: "button", onclick: verify }, t.verify));
    const accounts = el("div");
    const bad = (text) => { msg.className = "small bad"; msg.textContent = text; };
    async function send(e) {
      e.preventDefault();
      const res = await post("/client/company/signin", { email: email.value.trim(), lang });
      if (res.status !== 200) return bad(signInError(t, res));
      msg.className = "small good"; msg.textContent = t.codeSent;
      codePart.hidden = false; code.focus();
    }
    async function verify() {
      const res = await post("/client/company/signin/verify", { email: email.value.trim(), code: code.value.replace(/\D/g, "") });
      if (res.status !== 200) return bad(signInError(t, res));
      const list = (res.body.accounts || []).filter((a) => savedSession(JSON.stringify(a)));
      if (!list.length) return bad(t.badCode);
      const use = (a) => { store.set(a); run(); };
      if (list.length === 1) return use(list[0]);
      accounts.replaceChildren(el("h3", {}, t.pickAccount), el("div", { class: "links" }, ...list.map((a) => el("button", { type: "button", onclick: () => use(a) }, `${a.customer} · ${roleWord(t, a.role)}`))));
    }
    out.replaceChildren(el("section", { id: "signin", class: "panel" }, el("h2", {}, t.signInTitle), el("p", { class: "small" }, t.signInLead),
      el("form", { class: "ask", onsubmit: send }, el("label", { for: "si-email" }, t.email), email, el("button", { type: "submit" }, t.sendCode)),
      codePart, msg, accounts, el("p", { class: "small" }, t.orLink)));
  }

  function whoBar(r) {
    if (r.key) return $("who").replaceChildren();
    const out = async () => { await post("/client/company/signout", { session: r.session }); store.clear(); signIn(); };
    $("who").replaceChildren(el("span", { class: "small" }, fmt(t.signedInAs, { customer: r.customer, role: roleWord(t, r.role) })), el("button", { type: "button", class: "chip", onclick: out }, t.signOut));
  }

  function run() {
    $("title").textContent = t.title;
    $("privacy").textContent = t.privacy;
    const r = route(location.hash) || store.get();
    const out = $("out");
    $("company-page").textContent = t.companyPage;
    $("company-page").href = companyPageLink(r);
    if (!r) return signIn();
    whoBar(r);
    const show = sectionsFor(r);
    if (!show.length) { $("month").replaceChildren(); return say(out, t.nothingForRole, "bad"); }
    const sec = (id, title, sub) => { const body = el("div", { id: `${id}-body` }); sections[id] = body; return el("section", { id, class: "panel" }, el("h2", {}, title), sub ? el("p", { class: "small" }, sub) : null, body); };
    const parts = { pos: [t.Pos, t.PosSub, pos], bill: [t.Bill, t.BillSub, bill], carbon: [t.Carbon, t.CarbonSub, carbon], ask: [t.askTitle, "", ask] };
    out.replaceChildren(...show.map((id) => sec(id, parts[id][0], parts[id][1])));
    monthBar(r, show);
    for (const id of show) parts[id][2](r);
  }
  langPicker();
  run();
  addEventListener("hashchange", run);
}
