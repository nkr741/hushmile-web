// Hushmile group headcount (app 1.1.0, API 1.5.14). One script for both
// links the travel desk makes for a group booking:
//   tour.html#TOUR.KEY   the guide: add names, start a halt "leaves in N min",
//                        see who is not back and remind them on WhatsApp
//   board.html#TOUR.KEY  the passengers: tap your own name, "I'm back on the bus".
//                        Since API 1.6.46 the shared link only asks the guide to
//                        confirm; a personal link counts its own passenger.
// The key is after #, so it never reaches the web host, and it is sent to
// api.hushmile.com in a POST body, never in a URL. No accounts, no photos.
// The server decides which link is which (the answer's "role").

import { LANGUAGE_INFO, STRINGS } from "./i18n.js";
import { clock, language, LANGUAGES, pickLanguage, setLanguage, t } from "./hushmile-viewer.js";
import { withDeadline } from "./net1214.js";

export const TOUR_API = "https://api.hushmile.com/v1/tour";
/** How often an open page reads the list (the server allows this for a full bus behind one address). */
export const TOUR_POLL_MS = 20000;
export const TOUR_MAX_NAMES = 80;
export const TOUR_NAME_MAX = 40;
export const HALT_DEFAULT_MIN = 20;
export const HALT_MAX_MIN = 240;
export const EXTEND_MIN = 10;
/** How long the one Undo stays after a tap (UX-35). */
export const UNDO_MS = 10000;

const HEX32 = /^[0-9a-f]{32}$/;

/** "#tour.key" -> {tour, key}; null when the link is not a tour link. */
export function parseTourHash(hash) {
  const raw = String(hash || "").replace(/^#/, "").trim().toLowerCase();
  const [tour, key, ...rest] = raw.split(".");
  if (rest.length || !HEX32.test(tour || "") || !HEX32.test(key || "")) return null;
  return { tour, key };
}

/** The guide's "add names" box: one person per line, "Name, phone" for a
 * reminder number. Blank lines and repeats (same name and phone) are dropped. */
export function splitNames(text) {
  const out = [];
  const seen = new Set();
  for (const line of String(text || "").split(/\r?\n/)) {
    const at = line.lastIndexOf(",");
    const maybePhone = at >= 0 ? line.slice(at + 1).trim() : "";
    const isPhone = /^\+?[0-9 ()./-]{6,20}$/.test(maybePhone) && /[0-9]{6}/.test(maybePhone.replace(/[^0-9]/g, ""));
    const name = (isPhone ? line.slice(0, at) : line).replace(/\s+/g, " ").trim().slice(0, TOUR_NAME_MAX);
    if (!name) continue;
    const phone = isPhone ? maybePhone : "";
    const id = `${name.toLowerCase()}|${phone.replace(/[^0-9]/g, "")}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ name, phone });
  }
  return out;
}

/** Where the current halt stands. "now" is the server's clock when it gave
 * one, so a phone with a wrong clock still counts down right. */
export function haltState(view, now) {
  const h = view && view.halt;
  if (!h || typeof h.at !== "number") return { kind: "none" };
  if (typeof h.endedAt === "number") return { kind: "ended", endedAt: h.endedAt, place: h.place || "" };
  if (typeof h.leavesAt !== "number") return { kind: "none" };
  const left = h.leavesAt - now;
  if (left >= 0) return { kind: "open", leavesAt: h.leavesAt, minLeft: Math.ceil(left / 60000), place: h.place || "" };
  return { kind: "late", leavesAt: h.leavesAt, lateMin: Math.max(1, Math.floor(-left / 60000)), place: h.place || "" };
}

/** Not back first (in the guide's order), then back. */
export function missingFirst(pax) {
  const list = Array.isArray(pax) ? pax : [];
  return [...list.filter((p) => !p.back && p.asked), ...list.filter((p) => !p.back && !p.asked), ...list.filter((p) => p.back)];
}

/** UX-35: the people still to come back stay as rows; those back fold into
 * one "Back on the bus (n)" list. */
export function splitBack(pax) {
  const list = Array.isArray(pax) ? pax : [];
  return { waiting: list.filter((p) => !p.back), back: list.filter((p) => p.back) };
}

/** Same digits rule as the app (lib/voice/listen.dart waDigits). */
export function waDigits(phone, countryCode = "91") {
  let d = String(phone || "").replace(/[^0-9]/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) d = countryCode + d;
  return d;
}

/** WhatsApp with the reminder typed in; null without a usable number. */
export function nudgeLink(person, leavesAt) {
  const digits = waDigits(person && person.phone);
  if (digits.length < 10 || digits.length > 15) return null;
  const text = t.webTourNudgeText({ name: person.name, time: clock(leavesAt) });
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** Plain words for an error answer. */
export function errorWords(status, code) {
  if (status === 401) return t.webTourBadLink();
  if (status === 409 && code === "bad_state") return t.webTourClosed();
  if (status === 429 && code === "tour_full") return t.webTourFull();
  if (status === 429) return t.webTourBusy();
  if (status === 0) return t.webTourOffline();
  return t.webTourOffline();
}

/** One POST to the tour API; {ok, status, body}. status 0 = no connection. */
export async function tourPost(path, body, fetcher = globalThis.fetch) {
  try {
    const res = await fetcher(`${TOUR_API}/${path}`, withDeadline({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), referrerPolicy: "no-referrer", cache: "no-store" }));
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, body: json };
  } catch {
    return { ok: false, status: 0, body: null };
  }
}

/** 1.1.3: the reasons a guide gives for a person not on board when a halt ends. */
export const LEAVE_REASONS = ["left_tour", "travelling_separately", "waiting", "other"];

/** True when every missing person has a known reason. */
export function reasonsComplete(missing, reasons) {
  return (missing || []).every((m) => LEAVE_REASONS.includes((reasons || {})[m.id]));
}

/** One line of the halt log in the page language ("" for kinds it does not know). */
export function logLine(row) {
  const known = (k) => typeof STRINGS.en[k] === "function";
  const key = `webTourLog_${row && row.kind}`;
  if (!known(key)) return "";
  const why = row.reason && known(`webTourWhy_${row.reason}`) ? t[`webTourWhy_${row.reason}`]() : row.reason || t.webTourWhy_not_given();
  return t[key]({ name: row.name || "", reason: why });
}

/** 1.1.3+138: the whole-tour count line ("34 expected. 33 confirmed. One
 * still needs checking before departure."), or the ready line. */
export function crossHeadline(v) {
  const expected = Number(v && v.expected) || 0;
  const confirmed = Number(v && v.confirmed) || 0;
  const open = Number(v && v.open) || 0;
  if (expected > 0 && open === 0) return t.webXcReady({ n: expected });
  return t.webXcHead({ expected, confirmed, needs: t.webXcNeeds({ n: open }) });
}

/** Why one person still needs checking, in the page language. */
export function crossWhy(n) {
  const vehicle = n.vehicle || "";
  switch (n.why) {
    case "on_two_lists": return t.webXcTwoLists({ vehicles: [vehicle, ...(n.also || [])].filter(Boolean).join(", ") });
    case "moved": return t.webXcMoved({ from: n.movedFrom || "", vehicle });
    case "no_check_yet": return t.webXcNoCheck({ vehicle });
    default: return t.webXcNotTicked({ vehicle });
  }
}

/** The answer to a stop change, in plain words. */
export function swapWords(res) {
  if (res && res.ok && res.body && res.body.saved) return t.webSwOk();
  const check = (res && res.body && (res.body.check || res.body)) || {};
  const why = (check.whyNot || [])[0] || {};
  if (why.code === "late_arrival") return t.webSwLate({ n: why.lateMin || 1 });
  if (why.code === "next_booking") return t.webSwNext({ n: why.shortMin || 1 });
  if (res && res.status === 0) return t.webTourOffline();
  return t.webSwCant();
}

// ---- Page ------------------------------------------------------------------

function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  for (const kid of kids) if (kid != null) node.append(kid);
  return node;
}

function readSaved() {
  try {
    return localStorage.getItem("hushmile-lang");
  } catch {
    return null;
  }
}

function startPage() {
  const $ = (id) => document.getElementById(id);
  const link = parseTourHash(location.hash);
  let view = null;
  let skew = 0;
  let note = "";
  let busy = false;
  let timer = null;
  let minutes = HALT_DEFAULT_MIN;
  let undo = null; // {id, name, until}
  let undoTimer = null;
  let why = null; // {missing: [{id, name}], reasons: {id: reason}} while ending a halt with people missing
  let cross = null; // 1.1.3+138: the whole-tour passenger check, when asked
  let stops = null; // 1.1.3+138: the stops the guide may swap, when shown
  let swapNote = "";

  const now = () => Date.now() + skew;

  async function call(path, extra = {}) {
    if (!link) return;
    busy = true;
    const res = await tourPost(path, { tour: link.tour, key: link.key, ...extra });
    busy = false;
    if (res.ok && res.body) {
      view = res.body;
      if (typeof view.now === "number") skew = view.now - Date.now();
      note = view.open === false ? t.webTourClosed() : "";
    } else {
      note = errorWords(res.status, res.body && res.body.error);
      if (res.status === 401) view = null;
      if (res.status === 409 && res.body && res.body.error === "need_reason") {
        note = "";
        why = { missing: res.body.missing || [], reasons: why ? why.reasons : {} };
      }
    }
    paint();
    return res;
  }

  function paintStatic() {
    document.documentElement.lang = language();
    document.title = `Hushmile · ${t.webTourTitle()}`;
    $("title").textContent = t.webTourTitle();
    $("lang-label").textContent = t.language();
    $("privacy").textContent = t.privacy();
    const select = $("lang");
    select.replaceChildren(...["system", ...LANGUAGES].map((code) => el("option", { value: code, textContent: code === "system" ? t.languageSystem() : LANGUAGE_INFO[code].label })));
    select.value = readSaved() || "system";
  }

  function haltCard(guide) {
    const h = haltState(view, now());
    const box = el("section", { className: "card" });
    if (h.kind === "open" || h.kind === "late") {
      box.append(el("div", { className: "big", textContent: t.webTourLeavesAt({ time: clock(h.leavesAt) }) }));
      box.append(el("div", { className: h.kind === "late" ? "warn" : "sub", textContent: h.kind === "late" ? t.webTourLate({ n: h.lateMin }) : t.webTourLeavesIn({ n: h.minLeft }) }));
      if (h.place) box.append(el("div", { className: "sub", textContent: h.place }));
      box.append(el("div", { className: "count", textContent: t.webTourCount({ back: view.back || 0, total: view.total || 0 }) }));
    } else {
      box.append(el("div", { className: "sub", textContent: h.kind === "ended" ? t.webTourEnded() : t.webTourNoHalt() }));
    }
    if (guide && view.open !== false) {
      const row = el("div", { className: "row" });
      if (h.kind === "open" || h.kind === "late") {
        row.append(el("button", { type: "button", textContent: t.webTourExtend(), onclick: () => call("halt", { action: "extend", minutes: EXTEND_MIN }) }));
        row.append(el("button", { type: "button", className: "ghost", id: "halt-end", textContent: t.webTourEnd(), onclick: () => {
          const missing = view.missing || [];
          if (missing.length) { why = { missing, reasons: {} }; paint(); return; }
          call("halt", { action: "end", reasons: {} });
        } }));
      } else {
        const mins = el("input", { type: "number", min: "1", max: String(HALT_MAX_MIN), value: String(minutes), inputMode: "numeric", id: "halt-min" });
        mins.addEventListener("input", () => { minutes = Number(mins.value) || HALT_DEFAULT_MIN; });
        const place = el("input", { type: "text", maxLength: 60, id: "halt-place", placeholder: t.webTourPlace() });
        row.append(el("label", { className: "field" }, el("span", { textContent: t.webTourMinutes() }), mins));
        row.append(el("label", { className: "field" }, el("span", { textContent: t.webTourPlace() }), place));
        row.append(el("button", { type: "button", textContent: t.webTourStart(), onclick: () => {
          const n = Math.round(Number(mins.value));
          if (!(n >= 1 && n <= HALT_MAX_MIN)) return mins.focus();
          call("halt", { action: "start", minutes: n, place: place.value.trim() });
        } }));
      }
      box.append(row);
    }
    return box;
  }

  function personRow(p, guide, halt) {
    const row = el("li", { className: p.back ? "person back" : "person" });
    row.append(el("span", { className: "name", textContent: p.name }));
    if (p.back) {
      row.append(el("span", { className: "ok", textContent: `✓ ${t.webTourIsBack()}` }));
      // Only the guide can set someone back to not back, later on.
      if (guide && view.open !== false) row.append(el("button", { type: "button", className: "link", textContent: t.webTourNotBack(), onclick: () => call("back", { pax: p.id, back: false }) }));
    } else if (halt && p.asked && !guide) {
      row.append(el("span", { className: "warn", textContent: t.webTourAsked() }));
    } else if (halt) {
      if (p.asked) row.append(el("span", { className: "warn", textContent: t.webTourAskedGuide() }));
      row.append(el("button", { type: "button", textContent: guide ? t.webTourMark() : t.webTourBack(), onclick: () => markBack(p) }));
      if (guide) {
        const wa = nudgeLink(p, view.halt.leavesAt);
        row.append(wa ? el("a", { className: "btn ghost", href: wa, target: "_blank", rel: "noopener noreferrer", textContent: t.webTourNudge() }) : el("span", { className: "sub", textContent: t.webTourNoPhone() }));
      }
    }
    if (guide && p.pass && view.open !== false) {
      row.append(el("button", { type: "button", className: "link", textContent: t.webTourPassShare(), onclick: () => {
        if (navigator.share) navigator.share({ title: p.name, url: p.pass }).catch(() => {});
        else navigator.clipboard?.writeText(p.pass).catch(() => {});
      } }));
    }
    if (guide && view.open !== false) {
      row.append(el("button", { type: "button", className: "link", textContent: t.webTourRemove(), onclick: () => { if (confirm(`${t.webTourRemove()}: ${p.name}?`)) call("pax", { remove: [p.id] }); } }));
    }
    return row;
  }

  /** Ending a halt with people missing: one reason per name (1.1.3). */
  function whyCard() {
    const box = el("section", { className: "card warn", id: "why" });
    box.append(el("h2", { textContent: t.webTourWhyTitle() }));
    box.append(el("p", { className: "sub", textContent: t.webTourWhyHint() }));
    for (const m of why.missing) {
      const sel = el("select", { id: `why-${m.id}` }, el("option", { value: "", textContent: "—" }), ...LEAVE_REASONS.map((r) => el("option", { value: r, textContent: t[`webTourWhy_${r}`]() })));
      sel.value = why.reasons[m.id] || "";
      sel.addEventListener("change", () => { why.reasons[m.id] = sel.value; done.disabled = !reasonsComplete(why.missing, why.reasons); });
      box.append(el("label", { className: "field" }, el("span", { className: "name", textContent: m.name }), sel));
    }
    const done = el("button", { type: "button", id: "why-end", textContent: t.webTourEndNow(), onclick: async () => {
      if (!reasonsComplete(why.missing, why.reasons)) return;
      const res = await call("halt", { action: "end", reasons: why.reasons });
      if (res && res.ok) { why = null; paint(); }
    } });
    done.disabled = !reasonsComplete(why.missing, why.reasons);
    box.append(el("div", { className: "row" }, done, el("button", { type: "button", className: "ghost", textContent: t.webTourCancel(), onclick: () => { why = null; paint(); } })));
    return box;
  }

  /** The self check-in link for the current halt, as a QR for passengers' own cameras. */
  function checkinCard(url) {
    const box = el("section", { className: "card", id: "checkin" });
    box.append(el("h2", { textContent: t.webTourCheckin() }));
    const qr = globalThis.qrcode;
    if (typeof qr === "function") {
      try {
        const code = qr(0, "M");
        code.addData(url);
        code.make();
        box.append(el("img", { className: "qr", alt: t.webTourCheckin(), src: code.createDataURL(6, 2) }));
      } catch {}
    }
    box.append(el("p", { className: "sub", textContent: t.webTourCheckinHint() }));
    box.append(el("button", { type: "button", className: "ghost", textContent: t.webTourCheckinShare(), onclick: () => {
      if (navigator.share) navigator.share({ url }).catch(() => {});
      else navigator.clipboard?.writeText(url).catch(() => {});
    } }));
    return box;
  }

  /** A tap on "I'm back": one Undo for 10 seconds instead of one under every name. */
  async function markBack(p) {
    await call("back", { pax: p.id, back: true });
    if (note) return;
    undo = { id: p.id, name: p.name, asked: ((view && view.pax) || []).some((x) => x.id === p.id && x.asked) };
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => { undo = null; paintUndo(); }, UNDO_MS);
    paintUndo();
  }

  function paintUndo() {
    const bar = $("undo");
    if (!bar) return;
    bar.replaceChildren();
    bar.hidden = !undo;
    if (!undo) return;
    const was = undo;
    bar.append(el("span", { textContent: (was.asked ? t.webTourAskSnack : t.webTourSnack)({ name: was.name }) }));
    bar.append(el("button", { type: "button", id: "undo-btn", textContent: t.webTourUndoShort(), onclick: () => {
      clearTimeout(undoTimer);
      undo = null;
      paintUndo();
      call("back", { pax: was.id, back: false });
    } }));
  }


  /** 1.1.3+138: one count for every vehicle of the tour (read only). */
  function crossCard() {
    const box = el("section", { className: "card", id: "crosscheck" });
    box.append(el("h2", { textContent: t.webXcTitle() }));
    if (cross) {
      box.append(el("div", { className: cross.open ? "big warn" : "big ok", id: "xc-head", textContent: crossHeadline(cross) }));
      if ((cross.need || []).length) box.append(el("ul", { className: "people" }, ...cross.need.map((n) => el("li", { className: "person" }, el("span", { className: "name", textContent: n.name || "" }), el("span", { className: "sub", textContent: crossWhy(n) })))));
      for (const v of cross.vehicles || []) box.append(el("div", { className: "sub", textContent: t.webXcVehicleLine({ vehicle: v.vehicle || "", confirmed: v.confirmed || 0, listed: v.listed || 0 }) }));
    }
    box.append(el("div", { className: "row" }, el("button", { type: "button", id: "xc-run", className: cross ? "ghost" : "", textContent: t.webXcRun(), onclick: async () => {
      const res = await tourPost("crosscheck", { tour: link.tour, key: link.key });
      if (res.ok && res.body) cross = res.body;
      else note = errorWords(res.status, res.body && res.body.error);
      paint();
    } })));
    return box;
  }

  /** 1.1.3+138: swap a stop or switch an optional one, same price only. */
  function swapCard() {
    const box = el("section", { className: "card", id: "swap" });
    box.append(el("h2", { textContent: t.webSwTitle() }));
    box.append(el("p", { className: "sub", textContent: t.webSwHint() }));
    if (swapNote) box.append(el("p", { className: "warn", id: "sw-note", textContent: swapNote }));
    if (!stops) {
      box.append(el("button", { type: "button", className: "ghost", id: "sw-show", textContent: t.webSwShow(), onclick: async () => {
        const res = await tourPost("swap/check", { tour: link.tour, key: link.key });
        stops = res.ok && res.body ? res.body.stops || [] : [];
        if (!res.ok) swapNote = errorWords(res.status, res.body && res.body.error);
        paint();
      } }));
      return box;
    }
    const change = (ask) => async () => {
      const opKey = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, "0")).join("");
      const res = await tourPost("swap", { tour: link.tour, key: link.key, ...ask, opKey });
      swapNote = swapWords(res);
      const again = await tourPost("swap/check", { tour: link.tour, key: link.key });
      if (again.ok && again.body) stops = again.body.stops || [];
      paint();
    };
    const offerable = stops.filter((s) => (s.group || s.optional) && !s.reached);
    if (!offerable.length) box.append(el("p", { className: "sub", textContent: t.webSwNone() }));
    const list = el("ul", { className: "people" });
    for (const s of stops) {
      const row = el("li", { className: s.active ? "person" : "person back" }, el("span", { className: "name", textContent: s.place }));
      if (s.reached) row.append(el("span", { className: "ok", textContent: `✓ ${t.webSwReached()}` }));
      else if (s.group && !s.active) row.append(el("button", { type: "button", className: "ghost", textContent: t.webSwChoose({ place: s.place }), onclick: change({ group: s.group, choose: s.id }) }));
      else if (s.optional && !s.group) row.append(el("button", { type: "button", className: "ghost", textContent: s.active ? t.webSwOff({ place: s.place }) : t.webSwOn({ place: s.place }), onclick: change({ toggle: s.id }) }));
      list.append(row);
    }
    box.append(list);
    return box;
  }

  function paint() {
    const body = $("body");
    body.replaceChildren();
    if (!link || !view) {
      body.append(el("p", { className: "card warn", textContent: note || (link ? t.webTourOffline() : t.webTourBadLink()) }));
      return;
    }
    const guide = view.role === "guide";
    const trip = [view.company, view.vehicle].filter(Boolean).join(" · ");
    const route = [view.from, view.to].filter(Boolean).join(" → ");
    body.append(el("p", { className: "sub", textContent: [trip, route].filter(Boolean).join(" — ") }));
    if (note) body.append(el("p", { className: "card warn", textContent: note }));
    body.append(haltCard(guide));
    if (guide && why && why.missing.length) body.append(whyCard());
    if (guide && view.checkin && view.open !== false) body.append(checkinCard(view.checkin));
    const h = haltState(view, now());
    const halting = h.kind === "open" || h.kind === "late";
    const people = guide ? missingFirst(view.pax) : view.pax || [];
    if (!people.length) body.append(el("p", { className: "sub", textContent: t.webTourEmpty() }));
    else {
      if (!guide && halting) body.append(el("h2", { textContent: t.webTourPick() }));
      if (guide && halting) {
        const missing = people.filter((p) => !p.back).length;
        body.append(el("h2", { textContent: missing ? `${t.webTourMissing()} (${missing})` : t.webTourAllBack() }));
      }
      const open = halting && view.open !== false;
      const { waiting, back } = splitBack(people);
      if (waiting.length) body.append(el("ul", { className: "people" }, ...waiting.map((p) => personRow(p, guide, open))));
      if (back.length) {
        const fold = el("details", { className: "fold", id: "back-fold" });
        fold.append(el("summary", { textContent: t.webTourBackFold({ n: back.length }) }));
        fold.append(el("ul", { className: "people" }, ...back.map((p) => personRow(p, guide, open))));
        body.append(fold);
      }
    }
    if (halting) body.append(el("p", { className: "note", textContent: t.webTourCountHeads() }));
    if (guide && view.open !== false) body.append(swapCard());
    if (guide) body.append(crossCard());
    if (guide && view.open !== false) {
      const box = el("textarea", { id: "names", rows: 4, placeholder: t.webTourAddHint() });
      body.append(el("section", { className: "card" },
        el("h2", { textContent: t.webTourAddNames() }),
        el("p", { className: "sub", textContent: t.webTourAddHint() }),
        box,
        el("button", { type: "button", textContent: t.webTourAdd(), onclick: async () => {
          const add = splitNames(box.value);
          if (!add.length) return;
          await call("pax", { add });
          if (!note) box.value = "";
        } })));
      body.append(el("p", { className: "note", textContent: t.webTourGuideOnly() }));
    }
    if (guide && (view.log || []).length) {
      const fold = el("details", { className: "fold", id: "tour-log" });
      fold.append(el("summary", { textContent: t.webTourLog() }));
      fold.append(el("ul", { className: "log" }, ...view.log.map((r) => ({ r, line: logLine(r) })).filter((x) => x.line).map((x) => el("li", { textContent: `${clock(x.r.at)} · ${x.line}` }))));
      body.append(fold);
    }
    if (view.now) body.append(el("p", { className: "note", textContent: t.webTourUpdated({ time: clock(now()) }) }));
  }

  function schedule() {
    clearTimeout(timer);
    if (document.visibilityState !== "visible" || !link) return;
    timer = setTimeout(async () => {
      if (!busy && !document.querySelector("textarea:focus, input:focus")) await call("read");
      schedule();
    }, TOUR_POLL_MS);
  }

  $("lang").addEventListener("change", () => {
    const choice = $("lang").value;
    try {
      if (choice === "system") localStorage.removeItem("hushmile-lang");
      else localStorage.setItem("hushmile-lang", choice);
    } catch {}
    setLanguage(pickLanguage(choice === "system" ? null : choice, navigator.languages || [navigator.language]));
    paintStatic();
    paint();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") call("read").then(schedule);
    else clearTimeout(timer);
  });
  window.addEventListener("hashchange", () => location.reload());

  setLanguage(pickLanguage(readSaved(), navigator.languages || [navigator.language]));
  paintStatic();
  paint();
  if (link) call("read").then(schedule);
}

if (typeof document !== "undefined" && document.getElementById("tour-page")) startPage();
