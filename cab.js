// Hushmile office cab page, no sign-in (watch.hushmile.com/cab.html):
//   #e<key>   my office cab: started, about 5 minutes away, arrived (one
//             employee's own pickup or drop; cab number and the driver's
//             first name only)
//   #n<key>   am I coming for tomorrow's shift (the office's confirm ask)
// Both links are made in the app and shared by the office by hand. Only a
// hash of the key is kept on the server. The pure rules below are exported
// for the tests (test/cab_test.mjs).
import { CAB_LANGS, CAB_STRINGS } from "./cab-i18n.js";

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

/** Text for a failed request. */
export function failText(t, status) {
  return status === 0 ? t.offline : status === 429 ? t.busy : status === 410 ? t.expired : t.badLink;
}

export async function post(path, body, fetchFn = globalThis.fetch) {
  try {
    const res = await fetchFn(`${API}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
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

  async function alertPage(r, first = true) {
    if (first) say(t.loading);
    const res = await post("/cab/alert", { key: r.key });
    if (res.status !== 200) {
      // A passing network gap keeps the last good view and tries again.
      if (!first && res.status === 0) { timer = setTimeout(() => alertPage(r, false), POLL_MS); return; }
      return say(failText(t, res.status), res.status === 410 ? "warn" : "bad");
    }
    const v = res.body;
    document.title = t.title;
    const facts = el("dl", { class: "facts" },
      el("dt", {}, v.direction === "logout" ? t.drop : t.pickup), el("dd", {}, clock(v.plannedAt)),
      el("dt", {}, t.cab), el("dd", { class: "big" }, v.vehicle || "–"),
      ...(v.driver ? [el("dt", {}, t.driver), el("dd", {}, v.driver)] : []),
      ...(v.agency ? [el("dt", {}, t.from), el("dd", {}, v.agency)] : []));
    const parts = [card(alertView(t, v, clock)), facts];
    const again = keepLooking(v);
    if (again) parts.push(el("p", { class: "small" }, t.updated({ time: clock(Date.now()) })));
    parts.push(el("p", { class: "small" }, t.privacy));
    out.replaceChildren(...parts);
    if (again) timer = setTimeout(() => alertPage(r, false), POLL_MS);
  }

  async function confirmPage(r) {
    say(t.loading);
    const res = await post("/cab/confirm/view", { key: r.key });
    if (res.status !== 200) return say(failText(t, res.status), res.status === 410 ? "warn" : "bad");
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
