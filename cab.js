// Hushmile office cab page, no sign-in (watch.hushmile.com/cab.html):
//   #e<key>   my office cab: started, about 5 minutes away, arrived (one
//             employee's own pickup or drop; cab number and the driver's
//             first name only)
//   #n<key>   am I coming for tomorrow's shift (the office's confirm ask)
// The #e page also has (app 1.1.6, corporate Phase 2): the boarding code to
// tell the driver, "I need help" on a running trip (a call-112 link always
// there), "Rate this trip" (check.html#r with the same key), "Not coming"
// for the next shift and "Ask to change pickup". Where the employee is goes
// out only when they tap "Use where I am now" or "Share where I am now".
// Both links are made in the app and shared by the office by hand. Only a
// hash of the key is kept on the server. The pure rules below are exported
// for the tests (test/cab_test.mjs).
import { CAB_LANGS, CAB_STRINGS } from "./cab-i18n.js";
import { retryWhenOffline, withDeadline } from "./net1214.js";

export const API = "https://api.hushmile.com/v1";
export const POLL_MS = 30000;

/** Which page a link opens. */
export function route(hash) {
  const h = String(hash || "").replace(/^#/, "");
  let m;
  if ((m = /^e([0-9a-f]{32})$/.exec(h))) return { kind: "alert", key: m[1] };
  if ((m = /^n([0-9a-f]{32})$/.exec(h))) return { kind: "confirm", key: m[1] };
  return null;
}

export function pickLang(saved, prefs) {
  if (CAB_LANGS.includes(saved)) return saved;
  for (const p of prefs || []) {
    const c = String(p || "").slice(0, 2).toLowerCase();
    if (CAB_LANGS.includes(c)) return c;
  }
  return "en";
}

/** Cab state -> tone, title, body. clock(ms) formats a time. */
export function alertView(t, v, clock) {
  const login = v.direction !== "logout";
  const min = Number.isFinite(v.etaMin) ? Math.max(1, Math.round(v.etaMin)) : null;
  switch (v.state) {
    case "booked": return { tone: "quiet", title: t.booked, body: t.bookedBody({ time: clock(v.plannedAt) }) };
    case "started": return { tone: "quiet", title: t.started, body: min != null ? t.startedEta({ min }) : t.startedBody };
    case "near": return { tone: "good", title: t.near, body: t.nearBody({ min: min != null ? min : 5 }) };
    case "arrived": return { tone: "good", title: login ? t.arrived : t.dropped, body: (login ? t.arrivedBody : t.arrivedDropBody)({ time: clock(v.arrivedAt) }) };
    case "on_board": return { tone: "good", title: t.onBoard, body: t.onBoardBody };
    case "dropped": return { tone: "good", title: t.dropped, body: t.droppedBody };
    case "done": return { tone: "quiet", title: t.done, body: t.doneBody };
    case "missed": return { tone: "warn", title: t.missed, body: t.missedBody };
    case "cancelled": return { tone: "warn", title: t.cancelled, body: t.cancelledBody };
    default: return { tone: "warn", title: t.gone, body: t.goneBody };
  }
}

/** Whether the page should look again (the trip can still change). */
export function keepLooking(v) {
  return ["booked", "started", "near", "arrived"].includes(v.state) && !(v.state === "arrived" && v.direction === "logout");
}

/** The answer card of a confirm ask. */
export function answerText(t, answer) {
  return answer === "yes" ? t.saidYes : answer === "no" ? t.saidNo : "";
}

/** The rating page of this trip (check.html takes the cab key too). */
export function rateLink(key) {
  return `./check.html#r${key}`;
}

/** The boarding code card, or null. */
export function boardView(t, b) {
  if (!b) return null;
  if (b.state === "show" && /^\d{4}$/.test(b.code || "")) return { tone: "good", title: t.board, code: b.code, body: t.boardBody };
  if (b.state === "checked") return { tone: "good", title: t.board, body: t.boardChecked };
  if (b.state === "locked") return { tone: "warn", title: t.board, body: t.boardLocked };
  return null;
}

/** The next shift card: its line, the answer said and the one button. fmt(ms) -> [day, time]. */
export function nextView(t, n, fmt) {
  if (!n || !n.shiftAt) return null;
  const [day, time] = fmt(n.shiftAt);
  const said = n.answer === "no" ? t.saidNotComing : n.answer === "yes" ? t.saidComing : "";
  const v = { line: `${n.direction === "logout" ? t.drop : t.pickup}: ${t.nextLine({ day, time })}`, said, tone: n.answer === "no" ? "warn" : "quiet" };
  if (n.canChange) {
    v.button = n.answer === "no" ? "coming" : "notComing";
    v.note = t.untilCut({ time: fmt(n.cutoff)[1] + (fmt(n.cutoff)[0] !== day ? ` (${fmt(n.cutoff)[0]})` : "") });
  } else {
    v.note = t.tooLate;
  }
  return v;
}

/** What the employee reads about their last pickup change request. dayText("YYYY-MM-DD") -> words. */
export function changeText(t, c, dayText) {
  if (!c) return "";
  const a = { place: c.place || "", day: dayText(c.fromDay || ""), reason: c.reason || "" };
  return c.state === "waiting" ? t.changeWaiting(a) : c.state === "accepted" ? t.changeAccepted(a) : c.state === "declined" ? t.changeDeclined(a) : "";
}

/** Today in India as YYYY-MM-DD (n days on). */
export function istDay(nowMs, n = 0) {
  return new Date(nowMs + 5.5 * 3600000 + n * 86400000).toISOString().slice(0, 10);
}

/** A pickup change the page may send: "" when fine, else what to fix. */
export function checkChange(t, place, day, nowMs) {
  if (String(place || "").trim().length < 3) return t.changeNeedPlace;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "") || day < istDay(nowMs) || day > istDay(nowMs, 60)) return t.changeNeedDay;
  return "";
}

/** Text for a failed write on the trip page. */
export function writeFail(t, status, body) {
  const e = (body && body.error) || "";
  if (e === "too_late") return t.tooLate;
  if (e === "not_running") return t.notRunning;
  if (e === "too_soon") return t.helpSoon;
  if (status === 429) return t.tooMany;
  return failText(t, status);
}

/** Text for a failed request. */
export function failText(t, status) {
  return status === 0 ? t.offline : status === 429 ? t.busy : status === 410 ? t.expired : t.badLink;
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
    for (const kid of kids) if (kid != null) e.append(kid);
    return e;
  };
  let lang = pickLang((() => { try { return localStorage.getItem("hushmile-lang"); } catch { return null; } })(), navigator.languages || [navigator.language]);
  let t = CAB_STRINGS[lang];
  let timer = null;
  const out = $("out");
  const loc = () => (lang === "en" ? "en-IN" : `${lang}-IN`);
  const clock = (ms) => (ms ? new Date(ms).toLocaleTimeString(loc(), { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "");
  const dayOf = (ms) => new Date(ms).toLocaleDateString(loc(), { weekday: "long", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const card = (v) => el("section", { class: `card ${v.tone}`, role: v.tone === "bad" ? "alert" : "status" }, el("h2", {}, v.title), el("p", {}, v.body));
  const say = (text, tone = "quiet") => { out.replaceChildren(card({ tone, title: t.title, body: text })); };
  const stop = () => { if (timer) { clearTimeout(timer); timer = null; } };

  function langPicker() {
    const sel = $("lang");
    sel.replaceChildren(...CAB_LANGS.map((c) => el("option", { value: c }, { en: "English", hi: "हिन्दी", te: "తెలుగు", ta: "தமிழ்", kn: "ಕನ್ನಡ" }[c])));
    sel.value = lang;
    sel.onchange = () => { lang = sel.value; t = CAB_STRINGS[lang]; try { localStorage.setItem("hushmile-lang", lang); } catch {} document.documentElement.lang = lang; run(); };
    document.documentElement.lang = lang;
  }

  // Where the employee is, only when they tap a button that says so.
  function hereNow() {
    return new Promise((done) => {
      if (!navigator.geolocation) return done(null);
      navigator.geolocation.getCurrentPosition(
        (p) => done({ lat: Number(p.coords.latitude.toFixed(5)), lng: Number(p.coords.longitude.toFixed(5)) }),
        () => done(null),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    });
  }
  const fmt = (ms) => [dayOf(ms), clock(ms)];
  const dayText = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? dayOf(Date.parse(`${d}T12:00:00+05:30`)) : d);
  // The #e page: the cab state (looked at again every 30 s) and the parts
  // below it (read again when the state changes or after a tap; never while
  // a form is open, so nothing typed is lost).
  let more = null, lastState = "", editing = false, helpAsk = false, helpNote = "", changeNote = "", nextNote = "";
  let statusBox = null, extraBox = null;
  const loadMore = async (r) => { const res = await post("/cab/more", { key: r.key }); if (res.status === 200) more = res.body; };

  async function alertPage(r, first = true) {
    if (first) { say(t.loading); more = null; lastState = ""; editing = false; helpAsk = false; helpNote = changeNote = nextNote = ""; }
    const [res] = await Promise.all([post("/cab/alert", { key: r.key }), first ? loadMore(r) : null]);
    if (res.status !== 200) {
      // A passing network gap keeps the last good view and tries again.
      if (!first && res.status === 0) { timer = setTimeout(() => alertPage(r, false), POLL_MS); return; }
      say(failText(t, res.status), res.status === 410 ? "warn" : "bad");
      retryWhenOffline(res.status, out.firstChild, () => alertPage(r, true));
      return;
    }
    const v = res.body;
    if (!first && v.state !== lastState && !editing) await loadMore(r);
    lastState = v.state;
    document.title = t.title;
    const facts = el("dl", { class: "facts" },
      el("dt", {}, v.direction === "logout" ? t.drop : t.pickup), el("dd", {}, clock(v.plannedAt)),
      el("dt", {}, t.cab), el("dd", { class: "big" }, v.vehicle || "–"),
      ...(v.driver ? [el("dt", {}, t.driver), el("dd", {}, v.driver)] : []),
      ...(v.agency ? [el("dt", {}, t.from), el("dd", {}, v.agency)] : []));
    const parts = [card(alertView(t, v, clock)), facts];
    const again = keepLooking(v) || !!(more && more.help && more.help.can);
    if (again) parts.push(el("p", { class: "small" }, t.updated({ time: clock(Date.now()) })));
    if (first || !statusBox || !out.contains(statusBox)) {
      statusBox = el("div");
      extraBox = el("div");
      out.replaceChildren(statusBox, extraBox, el("p", { class: "small" }, t.privacy), el("p", { class: "small" }, t.placeNote));
    }
    statusBox.replaceChildren(...parts);
    if (!editing) paintExtras(r);
    if (again) timer = setTimeout(() => alertPage(r, false), POLL_MS);
  }

  function paintExtras(r) {
    const m = more || {};
    const parts = [];
    const b = boardView(t, m.board);
    if (b) parts.push(el("section", { class: `card ${b.tone}`, role: "status" }, el("h2", {}, b.title), ...(b.code ? [el("p", { class: "code", "aria-label": b.code.split("").join(" ") }, b.code)] : []), el("p", {}, b.body)));
    parts.push(helpCard(r, m.help || {}));
    if (m.rate) parts.push(el("section", { class: "card quiet" }, el("h2", {}, t.rate), el("p", {}, t.rateBody), el("div", { class: "links" }, el("a", { class: "btn", href: rateLink(r.key) }, t.rate))));
    const n = nextView(t, m.next, fmt);
    if (n) {
      const kids = [el("h2", {}, t.nextTitle), el("p", {}, n.line)];
      if (n.said) kids.push(el("p", { class: "said" }, n.said));
      if (n.button) kids.push(el("div", { class: "links" }, el("button", { type: "button", class: n.button === "notComing" ? "alt" : "", onclick: () => answerNext(r, n.button === "coming") }, n.button === "notComing" ? t.notComing : t.comingAfterAll)));
      kids.push(el("p", { class: "small", "aria-live": "polite" }, nextNote || n.note));
      parts.push(el("section", { class: `card ${n.tone}` }, ...kids));
    }
    const c = changeText(t, m.change, dayText);
    parts.push(el("section", { class: "card quiet" }, el("h2", {}, t.changeTitle),
      ...(c ? [el("p", {}, c)] : []),
      ...(changeNote ? [el("p", { class: "small", "aria-live": "polite" }, changeNote)] : []),
      el("div", { class: "links" }, el("button", { type: "button", class: "alt", onclick: () => changeForm(r) }, t.changeAsk))));
    extraBox.replaceChildren(...parts);
  }

  function helpCard(r, h) {
    const call = el("a", { class: "btn bad", href: "tel:112" }, t.call112);
    if (!h.can) return el("p", { class: "small" }, t.emergency, " ", el("a", { href: "tel:112" }, t.call112));
    const kids = [el("h2", {}, t.help)];
    if (helpAsk) {
      kids.push(el("p", {}, t.helpSure), el("div", { class: "links" },
        el("button", { type: "button", class: "danger", onclick: () => sendHelp(r, null) }, t.helpYes),
        el("button", { type: "button", class: "alt", onclick: () => { helpAsk = false; paintExtras(r); } }, t.cancel)));
    } else if (h.last) {
      kids.push(el("p", {}, t.helpSent({ time: clock(h.last) })), el("div", { class: "links" }, call,
        el("button", { type: "button", class: "alt", onclick: async () => { helpNote = t.saving; paintExtras(r); const at = await hereNow(); if (!at) { helpNote = t.noPlace; return paintExtras(r); } await sendHelp(r, at); } }, t.helpShare)));
    } else {
      kids.push(el("p", {}, t.helpBody), el("div", { class: "links" },
        el("button", { type: "button", class: "danger", onclick: () => { helpAsk = true; paintExtras(r); } }, t.helpButton), call));
    }
    if (helpNote) kids.push(el("p", { class: "small", role: "status" }, helpNote));
    kids.push(el("p", { class: "small" }, t.emergency));
    return el("section", { class: "card bad" }, ...kids);
  }

  async function sendHelp(r, at) {
    helpAsk = false;
    const res = await post("/cab/help", at ? { key: r.key, lat: at.lat, lng: at.lng } : { key: r.key });
    if (res.status === 200) {
      more = { ...(more || {}), help: { ...((more && more.help) || {}), can: true, last: res.body.at } };
      helpNote = res.body.shared ? t.helpShared : "";
    } else {
      helpNote = writeFail(t, res.status, res.body);
      if (res.body && res.body.at) more = { ...(more || {}), help: { ...((more && more.help) || {}), last: res.body.at } };
    }
    paintExtras(r);
  }

  async function answerNext(r, coming) {
    nextNote = t.saving;
    paintExtras(r);
    const res = await post("/cab/notcoming", { key: r.key, coming });
    if (res.status === 200) { more = res.body; nextNote = ""; } else nextNote = writeFail(t, res.status, res.body);
    paintExtras(r);
  }

  function changeForm(r) {
    editing = true;
    let pin = null;
    const now = Date.now();
    const place = el("textarea", { id: "chg-place", rows: "3", maxlength: "200" });
    const day = el("input", { id: "chg-day", type: "date", min: istDay(now), max: istDay(now, 60) });
    day.value = istDay(now, 1);
    const pinLine = el("p", { class: "small", "aria-live": "polite" });
    const note = el("p", { class: "small", role: "status" });
    const pinBtn = el("button", { type: "button", class: "alt" }, t.changeHere);
    const showPin = () => { pinLine.textContent = pin ? t.changeHereOn : ""; pinBtn.textContent = pin ? t.changeHereOff : t.changeHere; };
    pinBtn.onclick = async () => {
      if (pin) { pin = null; return showPin(); }
      pinLine.textContent = t.saving;
      pin = await hereNow();
      showPin();
      if (!pin) pinLine.textContent = t.noPlace;
    };
    const close = (text) => { editing = false; changeNote = text || ""; paintExtras(r); };
    const sendIt = async () => {
      const bad = checkChange(t, place.value, day.value, Date.now());
      if (bad) { note.textContent = bad; return; }
      note.textContent = t.saving;
      const res = await post("/cab/change", { key: r.key, place: place.value.trim().slice(0, 200), fromDay: day.value, ...(pin ? { lat: pin.lat, lng: pin.lng } : {}) });
      if (res.status !== 200) { note.textContent = writeFail(t, res.status, res.body); return; }
      more = res.body;
      close(t.changeSent);
    };
    extraBox.replaceChildren(el("section", { class: "card quiet" }, el("h2", {}, t.changeAsk),
      el("label", { for: "chg-place" }, t.changePlace), place,
      el("label", { for: "chg-day" }, t.changeFrom), day,
      el("div", { class: "links" }, pinBtn), pinLine,
      el("div", { class: "links" }, el("button", { type: "button", onclick: sendIt }, t.changeSend), el("button", { type: "button", class: "alt", onclick: () => close("") }, t.cancel)),
      note, el("p", { class: "small" }, t.placeNote)));
    place.focus();
  }

  async function confirmPage(r) {
    say(t.loading);
    const res = await post("/cab/confirm/view", { key: r.key });
    if (res.status !== 200) {
      say(failText(t, res.status), res.status === 410 ? "warn" : "bad");
      retryWhenOffline(res.status, out.firstChild, () => confirmPage(r));
      return;
    }
    let v = res.body;
    document.title = t.askTitle;
    const note = el("p", { class: "small", "aria-live": "polite" });
    const answer = async (coming) => {
      note.textContent = t.saving;
      const res2 = await post("/cab/confirm", { key: r.key, coming });
      if (res2.status !== 200) { note.textContent = failText(t, res2.status); return; }
      v = res2.body;
      paint();
    };
    const paint = () => {
      const said = answerText(t, v.answer);
      const parts = [
        el("section", { class: "card quiet" }, el("h2", {}, t.askTitle),
          el("p", {}, t.askBody({ name: v.name || "", client: v.client || v.agency || "", day: v.shiftAt ? dayOf(v.shiftAt) : v.day || "", time: v.shiftAt ? clock(v.shiftAt) : v.shift || "" })),
          el("p", { class: "small" }, v.direction === "logout" ? t.askLogout : t.askLogin)),
      ];
      if (said) parts.push(card({ tone: v.answer === "yes" ? "good" : "warn", title: t.askTitle, body: said }));
      parts.push(el("div", { class: "links" },
        el("button", { type: "button", class: v.answer === "yes" ? "on" : "", "aria-pressed": v.answer === "yes" ? "true" : "false", onclick: () => answer(true) }, t.yes),
        el("button", { type: "button", class: v.answer === "no" ? "alt on" : "alt", "aria-pressed": v.answer === "no" ? "true" : "false", onclick: () => answer(false) }, t.no)));
      note.textContent = "";
      parts.push(note, el("p", { class: "small" }, t.change), el("p", { class: "small" }, t.askPrivacy));
      out.replaceChildren(...parts);
    };
    paint();
  }

  function run() {
    stop();
    $("title").textContent = t.title;
    const r = route(location.hash);
    if (!r) return say(t.badLink, "bad");
    if (r.kind === "alert") return alertPage(r);
    return confirmPage(r);
  }
  langPicker();
  run();
  addEventListener("hashchange", run);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && route(location.hash)?.kind === "alert" && timer) { stop(); alertPage(route(location.hash), false); } });
}
