// Hushmile company portal security desk (watch.hushmile.com/company-live.html), corporate Phase 2.
// Two ways in, the same as the corporate portal:
//   - the standing company link (#m + 32 hex)
//   - a person's sign-in (work email + emailed code); roles admin and security see this page
// It shows the company's trips running today (cab number, the driver's first name, pickup or drop
// run, office, next stop number, how long ago the cab was last heard from, one state word) and every
// alert on the company's trips today, newest first, with when it was raised and cleared and when the
// travel office marked it as seen. It reads POST /v1/client/company/live every 20-30 seconds while the
// page is visible, and stops while it is hidden.
// No employee names, no phone numbers, no cab positions and no booking ids: the server leaves them out.
// A short sound and a browser pop-up for a new SOS, route or stop alert, only after the person turns
// them on with the button (the browser asks for pop-ups then). Nothing is sent anywhere by this page.
// The pure rules below are exported for the tests (test/company_live_test.mjs).
import { CL_LANGS, CL_STRINGS } from "./company-live-i18n.js";
import { plateText } from "./plate.js";
import { withDeadline } from "./net1214.js";

export const API = "https://api.hushmile.com/v1";
export const SESSION_STORE = "hushmile-company-session";
const SESSION_SHAPE = /^[0-9a-f]{32}$/;

/** The company key of a portal link (#m + 32 hex), or null. */
export function route(hash) {
  const m = /^m([0-9a-fA-F]{32})$/.exec(String(hash || "").replace(/^#/, ""));
  return m ? { key: m[1].toLowerCase() } : null;
}

/** The way back to the company page: with the company link's key, plain for a signed-in person. */
export function companyPageLink(r) { return r && r.key ? `./company.html#m${r.key}` : "./company.html"; }

/** A sign-in kept in this tab ({session, customer, role, sees, expiresAt}), or null when gone or ended. */
export function savedSession(raw, now = Date.now()) {
  let s;
  try { s = JSON.parse(String(raw || "")); } catch { return null; }
  if (!s || !SESSION_SHAPE.test(String(s.session || "")) || !(Number(s.expiresAt) > now)) return null;
  return { session: s.session, customer: String(s.customer || ""), role: String(s.role || ""), sees: Array.isArray(s.sees) ? s.sees.map(String) : [], expiresAt: Number(s.expiresAt) };
}

/** What a read sends to prove who is asking: the company link's key or the sign-in. */
export function authOf(r) { return r && r.key ? { key: r.key } : { session: r ? r.session : "" }; }

/** The company link sees the desk; a sign-in only when its role does (the server's "live"). */
export function seesDesk(r) { return !!(r && (r.key || (r.sees || []).includes("live"))); }

const ROLES = { admin: "roleAdmin", transport: "roleTransport", security: "roleSecurity", finance: "roleFinance", hr: "roleHr" };
export function roleWord(t, role) { return t[ROLES[role]] || String(role || ""); }

/** Fills {name} placeholders. */
export function fmt(s, args = {}) {
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(args, k) ? String(args[k]) : m));
}

export function pickLang(saved, prefs) {
  if (CL_LANGS.includes(saved)) return saved;
  for (const p of prefs || []) {
    const c = String(p || "").slice(0, 2).toLowerCase();
    if (CL_LANGS.includes(c)) return c;
  }
  return "en";
}

const locale = (lang) => (lang === "en" ? "en-IN" : `${lang}-IN`);
/** "3:42 pm" in India time. */
export function clock(ms, lang) {
  return new Date(ms).toLocaleTimeString(locale(lang), { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).replace(/\b(AM|PM)\b/g, (x) => x.toLowerCase());
}

/** How long ago the cab was last heard from. */
export function ageText(t, sec) {
  const s = Number(sec);
  if (!Number.isFinite(s) || s < 0) return t.ageNone;
  if (s < 60) return t.ageNow;
  if (s < 3600) return fmt(t.ageMin, { n: Math.floor(s / 60) });
  return fmt(t.ageHours, { n: Math.floor(s / 3600) });
}

const STATES = { sos: ["stSos", "bad"], no_update: ["stNoUpdate", "warn"], off_route: ["stOffRoute", "warn"], stopped: ["stStopped", "warn"], moving: ["stMoving", "good"], not_started: ["stNotStarted", "quiet"] };
const KINDS = { sos: "kindSos", silence: "kindSilence", route: "kindRoute", stop: "kindStop", checkin: "kindCheckin", late: "kindLate", help: "kindHelp" };

/** The plain words of an alert kind. */
export function kindWord(t, kind) { return t[KINDS[kind]] || t.alertsTitle; }

/** The kinds that ring (once the person turns sound and pop-ups on). */
export const LOUD = new Set(["sos", "route", "stop", "help"]);

/** One running trip as the page shows it. */
export function tripView(t, x, lang) {
  const [stateKey, tone] = STATES[x.state] || STATES.moving;
  const head = [fmt(t.tripN, { n: Number(x.ref) || 0 }), plateText(x.vehicle), String(x.driver || "")].filter(Boolean).join(" · ");
  const run = x.direction === "pickup" ? t.dirPickup : x.direction === "drop" ? t.dirDrop : "";
  const line = [run, x.office ? fmt(t.toOffice, { office: x.office }) : "", x.state === "not_started" && Number(x.depart) > 0 ? fmt(t.departs, { time: clock(Number(x.depart), lang) }) : ""].filter(Boolean).join(" · ");
  const stops = Number(x.stops) || 0, next = Number(x.next) || 0;
  const progress = stops > 0 ? (next > 0 ? fmt(t.nextStop, { n: next, of: stops }) : t.stopsDone) : "";
  return { head, line, progress, age: x.state === "not_started" ? "" : ageText(t, x.ageSec), state: t[stateKey], tone };
}

/** One alert as the page shows it. */
export function alertView(t, a, lang) {
  const open = !(Number(a.cleared) > 0) && a.kind !== "checkin" && a.kind !== "late" && a.kind !== "help";
  const head = [kindWord(t, a.kind), plateText(a.vehicle), Number(a.trip) > 0 ? fmt(t.tripN, { n: Number(a.trip) }) : ""].filter(Boolean).join(" · ");
  const lines = [fmt(t.raisedAt, { time: clock(Number(a.raised), lang) })];
  if (Number(a.cleared) > 0) lines.push(fmt(t.clearedAt, { time: clock(Number(a.cleared), lang) }));
  else if (open) lines.push(t.stillOpen);
  if (Number(a.farM) > 0) lines.push(fmt(t.far, { km: (Number(a.farM) / 1000).toLocaleString(locale(lang), { maximumFractionDigits: 1, minimumFractionDigits: 1 }) }));
  lines.push(Number(a.ackedAt) > 0 ? fmt(t.ackedAt, { time: clock(Number(a.ackedAt), lang) }) : t.notAcked);
  return { head, lines, tone: a.kind === "help" || (open && a.kind === "sos") ? "bad" : !open ? "quiet" : "warn" };
}

/** The route watch's settings in one line (empty when the server sent none). */
export function watchLine(t, w) {
  if (!w || typeof w !== "object") return "";
  if (w.on === false) return t.watchOff;
  const line = fmt(t.watchOn, { km: Number(w.km || 1).toLocaleString("en-IN", { maximumFractionDigits: 1 }), min: Number(w.stopMin || 5) });
  return w.nightOnly ? `${line} ${t.watchNight}` : line;
}

/**
 * The alerts to ring for: open SOS, route and stop alerts not seen in an earlier read.
 * The first read only learns what is there (an alert raised before the page opened does not ring).
 * Returns {ring, seen} with seen the ids known after this read.
 */
export function newAlerts(seen, alerts, first) {
  const known = new Set(seen || []);
  const ring = [];
  for (const a of alerts || []) {
    if (!first && !known.has(a.id) && LOUD.has(a.kind) && !(Number(a.cleared) > 0)) ring.push(a);
    known.add(a.id);
  }
  return { ring, seen: known };
}

/** The wait between reads: the server's pollSec, kept within 20 to 30 seconds. */
export function pollDelay(pollSec) {
  const s = Number(pollSec);
  return Math.min(30, Math.max(20, Number.isFinite(s) && s > 0 ? s : 25)) * 1000;
}

/** What a refused read says. */
export function failText(t, res) {
  if (!res || res.status === 0) return t.offline;
  if (res.status === 401) return t.signInAgain;
  if (res.status === 403) return t.nothingForRole;
  if (res.status === 429) return t.busy;
  if (res.status === 410) return t.offLink;
  if (res.status === 404) return t.badLink;
  return t.tryAgain;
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
  let t = CL_STRINGS[lang];
  const say = (box, text, tone = "quiet") => box.replaceChildren(el("p", { class: `small ${tone}`, role: tone === "bad" ? "alert" : "status" }, text));
  const store = {
    get() { try { return savedSession(sessionStorage.getItem(SESSION_STORE)); } catch { return null; } },
    set(a) { try { sessionStorage.setItem(SESSION_STORE, JSON.stringify(a)); } catch {} },
    clear() { try { sessionStorage.removeItem(SESSION_STORE); } catch {} },
  };

  // Reading: one timer, stopped while the page is hidden or another way in was chosen.
  let timer = 0, runId = 0, seen = new Set(), first = true, last = null, reading = false;
  const stop = () => { clearTimeout(timer); timer = 0; };

  // Sound and pop-ups: off until the person turns them on (a click, so the browser allows sound).
  let audio = null, ringOn = false;
  function beep() {
    if (!audio) return;
    try {
      const at = audio.currentTime;
      for (const [start, freq] of [[0, 880], [0.3, 660]]) {
        const o = audio.createOscillator(), g = audio.createGain();
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, at + start);
        g.gain.exponentialRampToValueAtTime(0.3, at + start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, at + start + 0.25);
        o.connect(g).connect(audio.destination);
        o.start(at + start); o.stop(at + start + 0.27);
      }
    } catch {}
  }
  function ring(list) {
    if (!ringOn || !list.length) return;
    beep();
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    for (const a of list.slice(0, 3)) {
      try { new Notification(fmt(t.newAlert, { kind: kindWord(t, a.kind) }), { body: [plateText(a.vehicle), clock(Number(a.raised), lang)].filter(Boolean).join(" · "), tag: `hushmile-live-${a.id}` }); } catch {}
    }
  }
  function ringButton() {
    const note = el("p", { class: "small", "aria-live": "polite" }, ringOn ? t.soundIsOn : "");
    const btn = el("button", { type: "button", id: "ring", "aria-pressed": String(ringOn), onclick: async () => {
      if (ringOn) { ringOn = false; return $("ring-box").replaceChildren(...ringButton()); }
      try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); await audio.resume(); } catch { audio = null; }
      ringOn = true;
      let pop = "Notification" in window;
      if (pop && Notification.permission === "default") { try { await Notification.requestPermission(); } catch {} }
      pop = pop && Notification.permission === "granted";
      $("ring-box").replaceChildren(...ringButton());
      if (!pop) $("ring-note").textContent = `${t.soundIsOn} ${t.soundNoPop}`;
    } }, ringOn ? t.soundOff : t.soundOn);
    note.id = "ring-note";
    return [btn, note];
  }

  const ended = (res) => {
    if (res.status !== 401 || route(location.hash)) return false;
    stop();
    store.clear();
    signIn(t.signInAgain);
    return true;
  };

  function draw(body) {
    const trips = body.trips || [], alerts = body.alerts || [];
    $("trips").replaceChildren(...(trips.length ? trips.map((x) => {
      const v = tripView(t, x, lang);
      return el("div", { class: `card ${v.tone}` }, el("p", {}, el("b", {}, v.head)), v.line ? el("p", { class: "small" }, v.line) : null,
        el("p", { class: `big ${v.tone}` }, v.state), v.progress ? el("p", {}, v.progress) : null, v.age ? el("p", { class: "small" }, v.age) : null);
    }) : [el("p", { class: "small" }, t.tripsNone)]));
    $("alerts").replaceChildren(...(alerts.length ? alerts.map((a) => {
      const v = alertView(t, a, lang);
      return el("div", { class: `card ${v.tone}` }, el("p", { class: v.tone === "quiet" ? "" : v.tone }, el("b", {}, v.head)), ...v.lines.map((l) => el("p", { class: "small" }, l)));
    }) : [el("p", { class: "small" }, t.alertsNone)]));
    $("watch").textContent = watchLine(t, body.watch);
    $("stamp").textContent = fmt(t.updated, { time: clock(Number(body.at) || Date.now(), lang) });
  }

  async function read(r, id) {
    stop();
    if (document.hidden) { $("stamp").textContent = t.paused; return; }
    if (reading) return; // one read at a time (a page shown again meets the timer)
    reading = true;
    const res = await post("/client/company/live", authOf(r));
    reading = false;
    if (id !== runId) { const now = route(location.hash) || store.get(); return now && seesDesk(now) && !$("desk").hidden ? read(now, runId) : undefined; }
    if (ended(res)) return;
    if (res.status !== 200) {
      say($("status"), failText(t, res), "bad");
      if (res.status === 403 || res.status === 404 || res.status === 410) return; // no use reading again
    } else {
      $("status").replaceChildren();
      last = res.body;
      draw(res.body);
      const got = newAlerts(seen, res.body.alerts, first);
      seen = got.seen; first = false;
      ring(got.ring);
    }
    if (!document.hidden) timer = setTimeout(() => read(r, id), pollDelay(res.body && res.body.pollSec));
  }

  // Sign in with a work email: the code comes by email (the same sign-in as the company page).
  function signIn(note = "") {
    stop();
    $("who").replaceChildren();
    $("desk").hidden = true;
    const out = $("signin");
    out.hidden = false;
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
    out.replaceChildren(el("h2", {}, t.signInTitle), el("p", { class: "small" }, t.signInLead),
      el("form", { class: "ask", onsubmit: send }, el("label", { for: "si-email" }, t.email), email, el("button", { type: "submit" }, t.sendCode)),
      codePart, msg, accounts, el("p", { class: "small" }, t.orLink));
  }

  function whoBar(r) {
    if (r.key) return $("who").replaceChildren();
    const out = async () => { stop(); await post("/client/company/signout", { session: r.session }); store.clear(); signIn(); };
    $("who").replaceChildren(el("span", { class: "small" }, fmt(t.signedInAs, { customer: r.customer, role: roleWord(t, r.role) })), el("button", { type: "button", class: "chip", onclick: out }, t.signOut));
  }

  function langPicker() {
    const sel = $("lang");
    sel.setAttribute("aria-label", t.language);
    sel.replaceChildren(...CL_LANGS.map((c) => el("option", { value: c }, { en: "English", hi: "हिन्दी", te: "తెలుగు", ta: "தமிழ்", kn: "ಕನ್ನಡ" }[c])));
    sel.value = lang;
    sel.onchange = () => { lang = sel.value; t = CL_STRINGS[lang]; try { localStorage.setItem("hushmile-lang", lang); } catch {} document.documentElement.lang = lang; labels(); if (last) draw(last); $("ring-box").replaceChildren(...ringButton()); };
    document.documentElement.lang = lang;
  }

  function labels() {
    document.title = t.title;
    $("title").textContent = t.title;
    $("privacy").textContent = t.privacy;
    $("trips-title").textContent = t.tripsTitle;
    $("alerts-title").textContent = t.alertsTitle;
    $("lead").textContent = fmt(t.lead, { n: Math.round(pollDelay(last && last.pollSec) / 1000) });
    $("company-page").textContent = t.companyPage;
  }

  function run() {
    stop();
    runId++;
    seen = new Set(); first = true; last = null;
    labels();
    const r = route(location.hash) || store.get();
    $("company-page").href = companyPageLink(r);
    if (!r) return signIn();
    $("signin").hidden = true;
    whoBar(r);
    if (!seesDesk(r)) { $("desk").hidden = true; return say($("status"), t.nothingForRole, "bad"); }
    $("desk").hidden = false;
    $("ring-box").replaceChildren(...ringButton());
    say($("trips"), t.loading);
    $("alerts").replaceChildren();
    read(r, runId);
  }

  document.addEventListener("visibilitychange", () => {
    const r = route(location.hash) || store.get();
    if (!r || !seesDesk(r) || $("desk").hidden) return;
    if (document.hidden) { stop(); $("stamp").textContent = t.paused; } else read(r, runId);
  });
  langPicker();
  run();
  addEventListener("hashchange", run);
}
