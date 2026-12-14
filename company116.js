// Company page, Phase 1 (API corp116): people the travel office lists for a
// company sign in with a code sent to their work email, see what their role
// allows, sign many duty slips at once, and see incidents shared with the
// company, the papers check, purchase orders and TDS. The standing link
// (#m<key>) keeps working as before and sees everything.
// The key or the sign-in goes to the server only in a POST body.
import { PRIMARY_RELAY } from "./hushmile-viewer.js";
import { dayText, monthText, rupees, w } from "./gaps114.js";
import { withDeadline } from "./net1214.js";

export const SIGNIN_API = `${PRIMARY_RELAY}/v1/client/company/signin`;
export const SIGNIN_VERIFY_API = `${PRIMARY_RELAY}/v1/client/company/signin/verify`;
export const SIGNOUT_API = `${PRIMARY_RELAY}/v1/client/company/signout`;
export const SIGN_MANY_API = `${PRIMARY_RELAY}/v1/client/company/slips/sign`;
export const MORE_API = `${PRIMARY_RELAY}/v1/client/company/more`;
export const SIGN_MANY_MAX = 50;
export const SESSION_STORE = "hushmile-company-session";
// Bills explained, purchase orders, CO₂ report and cab requests (app 1.1.5).
// It reads the same tab's sign-in (the same SESSION_STORE), so a signed-in
// person opens it without signing in again; the company link passes its key.
export const MONEY_PAGE = "./company-money.html";
const MONEY_SEES = ["invoices", "pos", "report", "trips"];

const HEX32 = /^[0-9a-f]{32}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE = /^\d{6}$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const text = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const count = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
const money = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const ROLES = ["admin", "transport", "security", "finance", "hr", "link"];
// "live" (corporate Phase 2): the security desk, for admin, security and the link (server corp117_watch.go).
const SEES = ["trips", "slips", "sign", "invoices", "report", "incidents", "compliance", "pos", "tds", "live"];

async function post(url, body, fetchFn) {
  const res = await fetchFn(url, withDeadline({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, ok: res.ok, body: json };
}

/** The body part that says who is asking: {key} for the link, {session} after sign-in; null when neither is valid. */
export function credBody(cred) {
  if (typeof cred === "string") return HEX32.test(cred) ? { key: cred } : null;
  if (cred && typeof cred.session === "string" && HEX32.test(cred.session)) return { session: cred.session };
  return null;
}

/** What a role may see; the link sees everything. */
export function cleanSees(list, role) {
  if (role === "link" || !Array.isArray(list)) return role === "link" ? [...SEES] : [];
  return SEES.filter((s) => list.includes(s));
}

/** One sign-in as the verify answer gives it, checked; null when it is not one. */
export function cleanAccount(a) {
  if (!a || typeof a !== "object" || !HEX32.test(String(a.session || ""))) return null;
  const role = ROLES.includes(a.role) ? a.role : "hr";
  return { session: a.session, agency: text(a.agency, 80), customer: text(a.customer, 80), role, sees: cleanSees(a.sees, role), expiresAt: Number.isFinite(a.expiresAt) ? a.expiresAt : 0 };
}

const ERRORS = { 400: "bad", 401: "sign_in", 403: "forbidden", 404: "not_found", 429: "busy", 502: "not_sent", 503: "unavailable" };
function errorOf(got) {
  if (got.status === 410) return got.body && got.body.error === "off" ? "off" : "expired";
  const e = got.body && got.body.error;
  if (got.status === 401 && e === "bad_code") return "wrong_code";
  if (got.status === 401 && (e === "code_expired" || e === "code_locked")) return "code_expired";
  return ERRORS[got.status] || "fail";
}

/** POST signin {email, lang}: {sent} or {error}. The same answer for a known and an unknown email. */
export async function askCode(email, lang, fetchFn = globalThis.fetch) {
  const e = String(email || "").trim().toLowerCase();
  if (!EMAIL.test(e) || e.length > 120) return { error: "bad_email" };
  try {
    const got = await post(SIGNIN_API, { email: e, lang }, fetchFn);
    if (got.ok && got.body && got.body.sent === true) return { sent: true };
    return { error: errorOf(got) };
  } catch {
    return { error: "fail" };
  }
}

/** POST signin/verify {email, code}: {accounts: [...]} or {error}. */
export async function checkCode(email, code, fetchFn = globalThis.fetch) {
  const e = String(email || "").trim().toLowerCase();
  const c = String(code || "").replace(/\s/g, "");
  if (!EMAIL.test(e)) return { error: "bad_email" };
  if (!CODE.test(c)) return { error: "bad_code" };
  try {
    const got = await post(SIGNIN_VERIFY_API, { email: e, code: c }, fetchFn);
    if (got.ok && got.body && Array.isArray(got.body.accounts)) {
      const accounts = got.body.accounts.map(cleanAccount).filter(Boolean).slice(0, 5);
      return accounts.length ? { accounts } : { error: "code_expired" };
    }
    return { error: errorOf(got) };
  } catch {
    return { error: "fail" };
  }
}

/** POST signout {session}. Never fails for the page: the sign-in is dropped here either way. */
export async function signOut(session, fetchFn = globalThis.fetch) {
  if (!HEX32.test(String(session || ""))) return;
  try { await post(SIGNOUT_API, { session }, fetchFn); } catch {}
}

/** POST slips/sign {key|session, slips, name, strokes}: {signed, skipped} or {error}. */
export async function signSlips(cred, ids, name, packed, fetchFn = globalThis.fetch) {
  const who = credBody(cred);
  const slips = [...new Set((ids || []).filter((id) => HEX32.test(String(id))))].slice(0, SIGN_MANY_MAX);
  if (!who || !slips.length) return { error: "gone" };
  try {
    const got = await post(SIGN_MANY_API, { ...who, slips, name: String(name).trim(), strokes: packed }, fetchFn);
    if (got.ok && got.body) return { signed: Array.isArray(got.body.signed) ? got.body.signed : [], skipped: Array.isArray(got.body.skipped) ? got.body.skipped : [] };
    if (got.status === 400) return { error: "need_more" };
    return { error: errorOf(got) };
  } catch {
    return { error: "fail" };
  }
}

/** POST more {key|session}: the Phase 1 parts as the role allows, checked; or {error}. */
export async function readMore(cred, fetchFn = globalThis.fetch) {
  const who = credBody(cred);
  if (!who) return { error: "not_found" };
  try {
    const got = await post(MORE_API, who, fetchFn);
    if (!got.ok || !got.body || typeof got.body !== "object") return { error: got.ok ? "fail" : errorOf(got) };
    return cleanMore(got.body);
  } catch {
    return { error: "fail" };
  }
}

/** The /more answer, checked and trimmed. A part the role may not see stays null. */
export function cleanMore(b) {
  const role = ROLES.includes(b.role) ? b.role : "hr";
  const list = (v, n) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object").slice(0, n) : null);
  const incidents = list(b.incidents, 200);
  const pos = list(b.pos, 100);
  const c = b.compliance && typeof b.compliance === "object" ? b.compliance : null;
  const tds = b.tds && typeof b.tds === "object" ? b.tds : null;
  const fit = (x) => ({ fit: count(x && x.fit), all: count(x && x.all) });
  return {
    role,
    name: text(b.name, 60),
    sees: cleanSees(b.sees, role),
    incidents: incidents && incidents.map((i) => ({
      kind: text(i.kind, 20), severity: ["low", "medium", "high"].includes(i.severity) ? i.severity : "medium", day: YMD.test(String(i.day || "")) ? i.day : "",
      summary: text(i.summary, 400), action: text(i.action, 400), state: i.state === "closed" ? "closed" : "open", trip: text(i.trip, 120),
    })),
    compliance: c && {
      kinds: Array.isArray(c.kinds) ? c.kinds.filter((k) => typeof k === "string").slice(0, 20) : [],
      vehicles: fit(c.counts && c.counts.vehicles), drivers: fit(c.counts && c.counts.drivers), guards: fit(c.counts && c.counts.guards),
    },
    pos: pos && pos.map((p) => ({ po: text(p.po, 40), amount: money(p.amount), used: money(p.used), left: money(p.left), to: YMD.test(String(p.to || "")) ? p.to : "", state: text(p.state, 12) })),
    tds: tds && { fy: /^\d{4}-\d{2}$/.test(String(tds.fy || "")) ? tds.fy : "", quarters: (list(tds.quarters, 4) || []).map((q) => ({ quarter: [1, 2, 3, 4].includes(q.quarter) ? q.quarter : 0, deducted: money(q.deducted), dueDay: YMD.test(String(q.dueDay || "")) ? q.dueDay : "", state: text(q.state, 12) })).filter((q) => q.quarter) },
  };
}

// ---- Lines for the page ---------------------------------------------------

const INCIDENT_KIND = { sos: "coIncSos", breakdown: "coIncBreakdown", accident: "coIncAccident", late: "coIncLate", route: "coIncRoute", complaint: "coIncComplaint", behaviour: "coIncBehaviour", vehicle: "coIncVehicle" };
const SEVERITY = { low: "coSevLow", medium: "coSevMedium", high: "coSevHigh" };
const ROLE_WORD = { admin: "coRoleAdmin", transport: "coRoleTransport", security: "coRoleSecurity", finance: "coRoleFinance", hr: "coRoleHr", link: "coRoleLink" };

export const roleWord = (role) => w(ROLE_WORD[role] || "coRoleHr");

/** One incident: "14 Jan 2027 · Breakdown · High" and what was done, or that it is still open. */
export function incidentLine(i) {
  return {
    left: [dayText(i.day), w(INCIDENT_KIND[i.kind] || "coIncOther"), w(SEVERITY[i.severity] || "coSevMedium")].filter(Boolean).join(" · "),
    right: [i.summary, i.state === "closed" ? (i.action ? w("coIncDone", { action: i.action }) : w("coIncClosed")) : w("coIncOpen")].filter(Boolean).join(" · "),
    late: i.state === "open" && i.severity === "high",
  };
}

/** One papers line: "Vehicles with papers in order" and "1 of 2". */
export function complianceRows(c) {
  if (!c) return [];
  const rows = [];
  for (const [k, word] of [["vehicles", "coPapersVehicles"], ["drivers", "coPapersDrivers"], ["guards", "coPapersGuards"]]) {
    if (c[k].all) rows.push([w(word), w("coOf", { n: c[k].fit, all: c[k].all }), c[k].fit < c[k].all]);
  }
  return rows;
}

const PO_STATE = { low: "coPoLow", expired: "coPoExpired", over: "coPoOver" };

/** One PO: "PO-7781" and "₹2,31,000 used · ₹19,000 left". */
export function poLine(p) {
  return {
    left: [p.po, p.to ? w("coPoTill", { day: dayText(p.to) }) : ""].filter(Boolean).join(" · "),
    right: [w("coPoUsed", { amount: rupees(p.used) }), w("coPoLeft", { amount: rupees(p.left) }), PO_STATE[p.state] ? w(PO_STATE[p.state]) : ""].filter(Boolean).join(" · "),
    late: !!PO_STATE[p.state],
  };
}

/** One TDS quarter still owed: "Quarter 2" and "₹3,900 deducted · certificate due by 15 Nov 2026". */
export function tdsLine(q) {
  const due = q.state === "mismatch" ? w("coTdsMismatch") : q.state === "not_due" ? w("coTdsNotDue", { day: dayText(q.dueDay) }) : w("coTdsDue", { day: dayText(q.dueDay) });
  return { left: w("coTdsQuarter", { n: q.quarter }), right: [w("coTdsDeducted", { amount: rupees(q.deducted) }), due].filter(Boolean).join(" · "), late: q.state !== "not_due" };
}

/** A sign-in kept in this tab only, with its end; null when it is gone or ended. */
export function readSession(raw, now = Date.now()) {
  try {
    const a = cleanAccount(JSON.parse(raw || "null"));
    return a && a.expiresAt > now ? a : null;
  } catch {
    return null;
  }
}

/** The words for a sign-in problem. */
export function signInWord(error) {
  return {
    bad_email: "coBadEmail", bad_code: "coBadCode", wrong_code: "coWrongCode", code_expired: "coCodeExpired", busy: "coSignInBusy",
    not_sent: "coCodeNotSent", unavailable: "coSignInOff", sign_in: "coSignInAgain",
  }[error] || "coSignInFail";
}

export { monthText };

/** Where the company travel page link goes: with #m<key> for the company link, plain for a signed-in person. */
export function moneyLink(key) {
  return typeof key === "string" && HEX32.test(key) ? `${MONEY_PAGE}#m${key}` : MONEY_PAGE;
}

/** Whether the company travel page has anything this way in may see. */
export function seesMoney(seesFn) {
  return MONEY_SEES.some((what) => seesFn(what));
}

// Corporate Phase 2 pages: the security desk (live trips and alerts) and
// questions on charges with the monthly budgets. Same key rule as moneyLink.
export const LIVE_PAGE = "./company-live.html";
export const DISPUTES_PAGE = "./company-disputes.html";

/** The security desk page for this way in (keeps a company link's key). */
export function liveLink(key) {
  return typeof key === "string" && HEX32.test(key) ? `${LIVE_PAGE}#m${key}` : LIVE_PAGE;
}

/** The questions on charges page for this way in (keeps a company link's key). */
export function disputesLink(key) {
  return typeof key === "string" && HEX32.test(key) ? `${DISPUTES_PAGE}#m${key}` : DISPUTES_PAGE;
}

/** The security desk is for the company link and the roles the server gives "live" (admin, security). */
export function seesLive(seesFn) {
  return !!seesFn("live");
}

/** Questions on charges are for the roles that see duty slips or invoices. */
export function seesDisputes(seesFn) {
  return !!(seesFn("slips") || seesFn("invoices"));
}
