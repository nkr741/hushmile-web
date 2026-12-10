// Watch page 1.1.4 (API 1.6.9): the family pass after the watch link
// (".f<key>"), browser alerts (Web Push), the night check-in, stop times, and
// the routes to the duty slip signing page (#s<key>) and the client statement
// page (#c<key>). Families never sign in: the pass key in the link is all the
// server sees, always in a POST body, never in a URL.
import { PRIMARY_RELAY, clock, language, t } from "./hushmile-viewer.js";
import { words114 } from "./words114.js";
import { plateText } from "./plate.js";

export const PASS_API = `${PRIMARY_RELAY}/v1/family/pass`;
export const PUSH_KEY_API = `${PRIMARY_RELAY}/v1/family/push/key`;
export const PUSH_ON_API = `${PRIMARY_RELAY}/v1/family/push`;
export const PUSH_OFF_API = `${PRIMARY_RELAY}/v1/family/push/off`;
export const CHECKIN_API = `${PRIMARY_RELAY}/v1/family/checkin`;
export const SLIP_VIEW_API = `${PRIMARY_RELAY}/v1/slip/view`;
export const SLIP_SIGN_API = `${PRIMARY_RELAY}/v1/slip/sign`;
export const STATEMENT_API = `${PRIMARY_RELAY}/v1/client/statement`;
export const STATEMENT_PDF_API = `${PRIMARY_RELAY}/v1/client/statement/pdf`;
export const ENQUIRY_API = `${PRIMARY_RELAY}/v1/family/enquiry`;
export const PASS_EVERY_MS = 2 * 60000;

const HEX32 = /^[0-9a-f]{32}$/;
export const w = (key, args) => words114(language(), key, args);

/** "#s<key>" opens the signing page, "#c<key>" the statement page; "" otherwise. */
export function pageFor(hash) {
  const h = String(hash || "").replace(/^#/, "").trim();
  const m = /^([sc])([0-9a-fA-F]{32})$/.exec(h);
  if (!m) return "";
  return `./${m[1] === "s" ? "sign" : "statement"}.html#${m[1]}${m[2].toLowerCase()}`;
}

/** The key after "#s" or "#c" on those pages; null when it is not one. */
export function pageKey(hash, kind) {
  const m = new RegExp(`^#?${kind}([0-9a-fA-F]{32})$`).exec(String(hash || "").trim());
  return m ? m[1].toLowerCase() : null;
}

async function post(url, body, fetchFn) {
  const res = await fetchFn(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, ok: res.ok, body: json };
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The night check-in as the page shows it; null when the trip has none. */
export function readNight(n) {
  if (!n || n.on !== true) return null;
  return { dueAt: num(n.dueAt), checkinAt: num(n.checkinAt), missedAt: num(n.missedAt) };
}

/** Stops and pickups with their times, checked (at most 20). */
export function readStops(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((s) => s && (s.kind === "pickup" || s.kind === "stop") && Number.isInteger(s.n))
    .slice(0, 20)
    .map((s) => ({
      n: s.n,
      kind: s.kind,
      place: typeof s.place === "string" ? s.place.slice(0, 80) : "",
      planned: num(s.planned),
      state: ["boarded", "reached", "no_show"].includes(s.state) ? s.state : "",
      doneAt: num(s.doneAt),
      etaMin: Number.isInteger(s.etaMin) && s.etaMin > 0 ? s.etaMin : null,
    }));
}

/**
 * POST /v1/family/pass {key}: {state: active|expired|off, expiresAt, push,
 * night, stops}; {state: "unknown"} for a key the server does not know (an
 * older server or a typo); null when offline.
 */
export async function readPass(key, fetchFn = globalThis.fetch) {
  if (!HEX32.test(String(key || ""))) return null;
  try {
    const got = await post(PASS_API, { key }, fetchFn);
    if (got.status === 404) return { state: "unknown" };
    if (!got.ok || !got.body) return null;
    const b = got.body;
    const state = ["active", "expired", "off"].includes(b.state) ? b.state : null;
    if (!state) return null;
    return { state, expiresAt: num(b.expiresAt), push: b.push === true, night: readNight(b.night), stops: readStops(b.stops), ...readStory(b) };
  } catch {
    return null;
  }
}

// ---- App 1.1.4 story items 1 to 3 -------------------------------------------

const text = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");

/**
 * What the pass adds (story114a.go): cab {driver first name, vehicle, since},
 * lastAt and quietMin (when the trip has been silent for the agency's
 * silence time), silenceMin, the server's now, and bookAgain {agency, phone}
 * after the arrival.
 */
export function readStory(b) {
  const out = { cab: null, lastAt: num(b.lastAt), quietMin: Number.isInteger(b.quietMin) && b.quietMin > 0 ? b.quietMin : null, silenceMin: Number.isInteger(b.silenceMin) ? b.silenceMin : null, serverNow: num(b.now), bookAgain: null };
  if (b.cab && typeof b.cab === "object" && (text(b.cab.driver, 40) || text(b.cab.vehicle, 40))) {
    out.cab = { driver: text(b.cab.driver, 40), vehicle: plateText(text(b.cab.vehicle, 40)), since: num(b.cab.since), changed: b.cab.changed === true };
  }
  if (b.bookAgain && typeof b.bookAgain === "object" && text(b.bookAgain.agency, 80)) {
    out.bookAgain = { agency: text(b.bookAgain.agency, 80), phone: text(b.bookAgain.phone, 20) };
  }
  return out;
}

/** Who drives now, and the line about a change (same link, same trip). */
export function cabLines(pass) {
  if (!pass || !pass.cab) return null;
  const c = pass.cab;
  return { now: w("cabNow", { driver: c.driver || "–", vehicle: c.vehicle || "–" }), changed: c.changed && c.since ? w("cabChanged", { at: clock(c.since) }) : "" };
}

/**
 * Honest silence: "No update for 25 min" once the trip has been silent for
 * the agency's silence time, else "Last update 3 min ago". Never "live".
 * [now] is this browser's clock; the server's clock is used for the gap.
 */
export function quietView(pass, now = Date.now(), readAt = now) {
  if (!pass || !pass.lastAt) return null;
  const serverNow = (pass.serverNow || readAt) + Math.max(0, now - readAt);
  const mins = Math.max(0, Math.floor((serverNow - pass.lastAt) / 60000));
  const limit = pass.silenceMin || 25;
  if (mins >= limit) return { quiet: true, title: w("noUpdate", { n: mins }), body: w("noUpdateBody") };
  return { quiet: false, title: mins < 1 ? w("lastHeardNow") : w("lastHeard", { n: mins }), body: "" };
}

/** The enquiry form, checked before sending; null when fine, else the words. */
export function enquiryProblem(f, today) {
  const phone = String(f.phone || "").replace(/[\s-]/g, "");
  const pax = Number(f.pax);
  if (String(f.name || "").trim().length < 2 || !/^\+?\d{10,13}$/.test(phone) || String(f.from || "").trim().length < 2 || String(f.to || "").trim().length < 2) return w("fCheck");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(f.date || "")) || String(f.date) < today || !Number.isInteger(pax) || pax < 1 || pax > 60) return w("fCheck");
  return null;
}

/** POST /v1/family/enquiry: "sent", "check", "busy" or "fail". */
export async function sendEnquiry(key, f, fetchFn = globalThis.fetch) {
  if (!HEX32.test(String(key || ""))) return "fail";
  try {
    const got = await post(ENQUIRY_API, { key, name: String(f.name || "").trim(), phone: String(f.phone || "").replace(/[\s-]/g, ""), from: String(f.from || "").trim(), to: String(f.to || "").trim(), date: f.date, pax: Number(f.pax), website: String(f.website || "") }, fetchFn);
    if (got.ok && got.body && got.body.sent === true) return "sent";
    return got.status === 429 ? "busy" : got.status === 400 ? "check" : "fail";
  } catch {
    return "fail";
  }
}

// One date style everywhere, as in the app (lib/fmt114.dart, Naveen's
// review of build 142): "11 Jan 2027" for a day, "11 Jan 2027, 12:30 pm" for
// a moment, month names in the reader's language, a 12-hour clock, and
// no-break spaces so a date never wraps.
const NBSP = "\u00A0";

/** "11 Jan 2027" from "2027-01-11" (anything else comes back as it was). */
export function dayText(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || "").trim());
  if (!m || +m[2] < 1 || +m[2] > 12) return ymd || "";
  return `${+m[3]}${NBSP}${t.monthsShort().split(" ")[+m[2] - 1]}${NBSP}${m[1]}`;
}

/** "11 Jan 2027, 12:30 pm" for a moment (milliseconds). */
export function whenText(ms) {
  const d = new Date(ms);
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${dayText(ymd)}, ${clock(ms).replace(" ", NBSP)}`;
}

/** The line under the journey: until when the link works, or that it stopped. */
export function passLine(pass, now = Date.now()) {
  if (!pass) return "";
  if (pass.state === "off") return w("passOff");
  if (pass.state === "expired" || (pass.expiresAt && pass.expiresAt <= now)) return w("passEnded");
  if (pass.state === "active" && pass.expiresAt) return w("passUntil", { at: whenText(pass.expiresAt) });
  return "";
}

/** What the night check-in box shows. */
export function nightView(night, now = Date.now()) {
  if (!night) return null;
  if (night.checkinAt) return { title: w("checkinTitle"), line: w("checkinDone", { at: clock(night.checkinAt) }), button: false };
  if (night.missedAt) return { title: w("checkinTitle"), line: w("checkinMissed"), button: true };
  if (night.dueAt) return { title: w("checkinTitle"), line: w("checkinWaiting", { at: clock(night.dueAt) }), button: true };
  return { title: w("checkinTitle"), line: w("checkinAsk"), button: false };
}

export async function sendCheckin(key, fetchFn = globalThis.fetch) {
  if (!HEX32.test(String(key || ""))) return null;
  try {
    const got = await post(CHECKIN_API, { key }, fetchFn);
    return got.ok && got.body ? readNight(got.body.night) : null;
  } catch {
    return null;
  }
}

/** One line per stop or pickup. */
export function stopLines(stops) {
  return stops.map((s) => {
    const name = s.kind === "pickup" ? (s.place || w("stopPickup", { n: s.n })) : s.place;
    let when = "";
    if (s.state === "boarded" && s.doneAt) when = w("stopBoarded", { at: clock(s.doneAt) });
    else if (s.state === "reached" && s.doneAt) when = w("stopReached", { at: clock(s.doneAt) });
    else if (s.state === "no_show") when = w("stopNoShow");
    else if (s.etaMin) when = w("stopEta", { n: s.etaMin });
    else if (s.planned) when = w("stopPlanned", { at: clock(s.planned) });
    return { name, when, done: s.state === "boarded" || s.state === "reached" };
  });
}

// ---- Browser alerts (Web Push, VAPID) -------------------------------------

/** "ok", "ios" (iPhone Safari outside the Home Screen), or "no". */
export function pushSupport(env = globalThis) {
  const nav = env.navigator || {};
  const hasSw = !!nav.serviceWorker;
  const hasPush = typeof env.PushManager !== "undefined" && typeof env.Notification !== "undefined";
  if (hasSw && hasPush) return "ok";
  const ua = String(nav.userAgent || "");
  if (/iPhone|iPad|iPod/.test(ua)) return "ios";
  return "no";
}

export function b64uToBytes(text) {
  const clean = String(text).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(clean + "===".slice((clean.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function bytesToB64u(buf) {
  let bin = "";
  for (const b of new Uint8Array(buf)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The subscription as the server takes it. */
export function subForServer(sub) {
  const json = typeof sub.toJSON === "function" ? sub.toJSON() : sub;
  const keys = json.keys || {};
  return { endpoint: String(json.endpoint || ""), keys: { p256dh: String(keys.p256dh || ""), auth: String(keys.auth || "") } };
}

/**
 * Turn alerts on: ask once, subscribe with the server's public key and send
 * the subscription with the family key. "on", "blocked" or "fail".
 */
export async function alertsOn(key, { reg, fetchFn = globalThis.fetch, askPermission, lang = language() }) {
  try {
    const perm = await askPermission();
    if (perm !== "granted") return perm === "denied" ? "blocked" : "fail";
    const keyRes = await fetchFn(PUSH_KEY_API, { method: "GET" });
    if (!keyRes.ok) return "fail";
    const pub = (await keyRes.json()).key;
    if (typeof pub !== "string" || pub.length < 80) return "fail";
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(pub) });
    const got = await post(PUSH_ON_API, { key, sub: subForServer(sub), lang }, fetchFn);
    return got.ok ? "on" : "fail";
  } catch {
    return "fail";
  }
}

/** Turn alerts off for this browser (server first, then the browser). */
export async function alertsOff(key, { reg, fetchFn = globalThis.fetch }) {
  try {
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return true;
    await post(PUSH_OFF_API, { key, endpoint: subForServer(sub).endpoint }, fetchFn).catch(() => null);
    await sub.unsubscribe();
    return true;
  } catch {
    return false;
  }
}

// ---- Duty slip signing (#s<key>) ------------------------------------------

/** GET-like read of a slip (POST body). {state, slip, ...} or {error}. */
export async function readSlip(key, fetchFn = globalThis.fetch) {
  if (!HEX32.test(String(key || ""))) return { error: "not_found" };
  try {
    const got = await post(SLIP_VIEW_API, { key }, fetchFn);
    if (got.status === 404) return { error: "not_found" };
    if (got.status === 410) return { error: "expired" };
    if (!got.ok || !got.body || typeof got.body.slip !== "object") return { error: "fail" };
    return got.body;
  } catch {
    return { error: "fail" };
  }
}

/** Pen strokes from the canvas (CSS pixels) to the server's 0..1000 box. */
export function packStrokes(strokes, width, height) {
  const out = [];
  for (const st of strokes) {
    const flat = [];
    for (const [x, y] of st) {
      flat.push(Math.max(0, Math.min(1000, Math.round((x / width) * 1000))), Math.max(0, Math.min(1000, Math.round((y / height) * 1000))));
    }
    if (flat.length >= 2) out.push(flat);
  }
  return out;
}

export function strokePoints(packed) {
  return packed.reduce((n, st) => n + st.length / 2, 0);
}

/** Enough to send: a name of 2+ letters and 8+ points. */
export function readyToSign(name, packed) {
  return String(name || "").trim().length >= 2 && strokePoints(packed) >= 8;
}

export async function signSlip(key, name, packed, fetchFn = globalThis.fetch) {
  try {
    const got = await post(SLIP_SIGN_API, { key, name: String(name).trim(), strokes: packed }, fetchFn);
    if (got.ok && got.body) return got.body;
    if (got.status === 410) return { error: "expired" };
    if (got.status === 409) return { error: "signed" };
    if (got.status === 400) return { error: "need_more" };
    if (got.status === 404) return { error: "not_found" };
    return { error: "fail" };
  } catch {
    return { error: "fail" };
  }
}

/** The facts on a slip, as label/value rows. */
export function slipRows(slip) {
  const s = slip || {};
  const rows = [
    [w("slipDay"), dayText(s.day)],
    [w("slipRoute"), [s.from, s.to].filter(Boolean).join(" → ")],
    [w("slipVehicle"), plateText(s.vehicle)],
    [w("slipDriver"), s.driver],
    [w("slipStart"), num(s.startAt) ? clock(s.startAt) : ""],
    [w("slipEnd"), num(s.endAt) ? clock(s.endAt) : ""],
    [w("slipKm"), num(s.km) ? String(Math.round(s.km * 10) / 10) : ""],
    [w("slipHours"), num(s.hours) ? String(Math.round(s.hours * 10) / 10) : ""],
  ];
  for (const c of Array.isArray(s.charges) ? s.charges : []) {
    const label = { toll: w("slipToll"), parking: w("slipParking"), permit: w("slipPermit") }[c.kind];
    if (label && num(c.amount)) rows.push([label, rupees(c.amount)]);
  }
  return rows.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "");
}

export function rupees(n) {
  const v = Number(n) || 0;
  return `₹${v.toLocaleString("en-IN", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

// ---- Client statement (#c<key>) -------------------------------------------

export async function readStatement(key, fetchFn = globalThis.fetch) {
  if (!HEX32.test(String(key || ""))) return { error: "not_found" };
  try {
    const got = await post(STATEMENT_API, { key }, fetchFn);
    if (got.status === 404) return { error: "not_found" };
    if (got.status === 410) return { error: got.body && got.body.error === "off" ? "off" : "expired" };
    if (!got.ok || !got.body) return { error: "fail" };
    return got.body;
  } catch {
    return { error: "fail" };
  }
}

export async function statementPdf(key, fetchFn = globalThis.fetch) {
  try {
    const res = await fetchFn(STATEMENT_PDF_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}
