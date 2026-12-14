// Hushmile company portal: trip questions and budgets (watch.hushmile.com/company-disputes.html).
// Two ways in, the same as the other company pages:
//   - the standing company link (#m + 32 hex): everything
//   - a person's sign-in (work email + emailed code; the same sign-in as company-money.html,
//     kept in this tab): the company's admin, transport and finance people. Amounts and the
//     budgets only for the roles that see invoices (admin, finance).
// Parts:
//   - the finished trips of this month and last month, each with "Question this trip": what is
//     wrong (km, waiting, no-show, tolls and parking, something else), a short note and the
//     amount the company thinks is right
//   - the company's questions with their state and the travel agency's answer, and the check
//     link of the trip's sealed duty slip
//   - the monthly budgets with what is spent (admin and finance)
// No driver phone numbers, no employee names, no booking ids: the server leaves them out; a
// trip is named by a reference that cannot be turned back into a booking.
// The pure rules below are exported for the tests (test/company_disputes_test.mjs).
import { CD_LANGS, CD_STRINGS } from "./company-disputes-i18n.js";
import { busyWhile, retryWhenOffline, withDeadline } from "./net1214.js";

export const API = "https://api.hushmile.com/v1";

/** The company key of a portal link (#m + 32 hex), or null. */
export function route(hash) {
  const m = /^m([0-9a-fA-F]{32})$/.exec(String(hash || "").replace(/^#/, ""));
  return m ? { key: m[1].toLowerCase() } : null;
}

/** The way back to the company page: with the company link's key, plain for a signed-in person. */
export function companyPageLink(r) { return r && r.key ? `./company.html#m${r.key}` : "./company.html"; }

// The same tab store as company.html and company-money.html: one sign-in for the portal.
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

/** Whether this way in may use the page: the link, or a role that sees duty slips or invoices. */
export function mayUse(r) {
  if (r && r.key) return true;
  const sees = new Set((r && r.sees) || []);
  return sees.has("slips") || sees.has("invoices");
}

const ROLES = { admin: "roleAdmin", transport: "roleTransport", security: "roleSecurity", finance: "roleFinance", hr: "roleHr" };
export function roleWord(t, role) { return role === "link" ? t.byLink : t[ROLES[role]] || String(role || ""); }

/** Fills a string's {name} placeholders. */
export function fmt(s, args = {}) {
  return String(s).replace(/\{(\w+)\}/g, (all, k) => (Object.hasOwn(args, k) ? String(args[k]) : all));
}

/** ₹ with Indian grouping; paise only when there are any. */
export function rupees(v) {
  const x = Number(v || 0);
  const s = "₹" + Math.abs(x).toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(x) ? 0 : 2, maximumFractionDigits: 2 });
  return x < 0 ? "−" + s : s;
}

const locale = (lang) => (lang === "en" ? "en-IN" : `${lang}-IN`);
export function monthLabel(month, lang) {
  const [y, m] = String(month).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(locale(lang), { month: "long", year: "numeric", timeZone: "UTC" });
}
export function dayLabel(day, lang) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ""))) return String(day || "");
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(locale(lang), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export const KINDS = ["km", "waiting", "no_show", "tolls", "other"];

/** Only the sealed duty slip's own check page is shown as a link. */
export function slipLink(url) {
  return /^https:\/\/watch\.hushmile\.com\/#b[A-Za-z0-9_-]{8,80}$/.test(String(url || "")) ? String(url) : "";
}

/** The question body from the form's fields; null when something is missing or wrong. */
export function disputeBody(auth, ref, f) {
  const kind = String(f.kind || "");
  const note = String(f.note || "").trim().slice(0, 300);
  if (!/^[0-9a-f]{24}$/.test(String(ref || "")) || !KINDS.includes(kind) || note.length < 3) return null;
  const body = { ...auth, ref, kind, note };
  const raw = String(f.amount || "").trim();
  if (raw !== "") {
    const amount = Number(raw.replace(/[₹,\s]/g, ""));
    if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) return null;
    body.amount = amount;
  }
  return body;
}

/** One trip line in words: when, where, and (for roles that see money) what was billed. */
export function lineView(t, l, money, lang = "en") {
  return {
    ref: String(l.ref || ""),
    head: fmt(t.tripLine, { day: dayLabel(l.day, lang), from: l.from || "", to: l.to || "", vehicle: l.vehicle || "" }),
    km: fmt(t.kmWait, { km: Number(l.km || 0).toLocaleString("en-IN", { maximumFractionDigits: 1 }), min: Number(l.waitMin || 0) }),
    money: money ? (l.hasFare ? (Number(l.charges) > 0 ? fmt(t.fareLine, { fare: rupees(l.fare), charges: rupees(l.charges) }) : fmt(t.fareOnly, { fare: rupees(l.fare) })) : t.noFare) : "",
  };
}

const TONES = { open: "warn", accepted: "good", kept: "" };

/** One question in words, with the agency's answer and the slip's check link. */
export function disputeView(t, d, money, lang = "en") {
  const state = ["open", "accepted", "kept"].includes(d.state) ? d.state : "open";
  return {
    ref: String(d.ref || ""),
    tone: TONES[state],
    head: fmt(t.tripLine, { day: dayLabel(d.day, lang), from: d.from || "", to: d.to || "", vehicle: d.vehicle || "" }),
    kind: t[`kind_${d.kind}`] || t.kind_other,
    state: t[`st_${state}`],
    said: fmt(t.youSaid, { who: roleWord(t, d.byRole), note: d.note || "" }),
    claimed: Number(d.claimed || 0) > 0 ? fmt(t.claimed, { amount: rupees(d.claimed) }) : "",
    billed: money && Number(d.billed || 0) > 0 ? fmt(t.billedWas, { amount: rupees(d.billed) }) : "",
    corrected: money && state === "accepted" ? fmt(t.correctedTo, { amount: rupees(d.corrected) }) : "",
    answer: state !== "open" && d.answer ? fmt(t.answer, { text: d.answer }) : "",
    link: slipLink(d.check),
  };
}

const BUDGET_TONES = { ok: "good", near: "warn", over: "bad" };

/** One budget in words. */
/** The travel agency's person for trip questions ({name, phone, email} from the server), or null. */
export function contactView(t, c) {
  if (!c || typeof c !== "object") return null;
  const name = String(c.name || "").trim();
  const phone = String(c.phone || "").trim();
  const email = String(c.email || "").trim();
  const dial = phone.replace(/[^\d+]/g, "");
  const tel = /^\+?\d{6,15}$/.test(dial) ? `tel:${dial}` : "";
  const mail = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) ? `mailto:${email}` : "";
  if (!tel && !mail) return null;
  return {
    line: fmt(t.contactLine, { name: name || phone || email }),
    call: tel ? { href: tel, text: fmt(t.contactCall, { phone }) } : null,
    mail: mail ? { href: mail, text: fmt(t.contactMail, { email }) } : null,
  };
}

export function budgetView(t, b) {
  const state = BUDGET_TONES[b.state] ? b.state : "ok";
  return {
    name: b.costCentre ? String(b.costCentre) : t.wholeCompany,
    line: fmt(t.budgetLine, { spent: rupees(b.spent), amount: rupees(b.amount), pct: Number(b.pct || 0) }),
    state: t[`b_${state}`],
    tone: BUDGET_TONES[state],
  };
}

/** What a refused read or question says. */
export function failText(t, res) {
  const code = res.body && res.body.error;
  if (code === "already_open") return t.alreadyOpen;
  if (code === "bad_dispute") return t.badDispute;
  if (res.status === 0) return t.offline;
  if (res.status === 401) return t.signInAgain;
  if (res.status === 403) return t.nothingForRole;
  if (res.status === 429) return code === "rate_limited" ? t.tooMany : t.busy;
  if (res.status === 410) return t.offLink;
  if (res.status === 404) return code === "not_found" && res.asked === "dispute" ? t.tripGone : t.badLink;
  return t.tryAgain;
}

/** What a refused sign-in says. */
export function signInError(t, res) {
  const code = res.body && res.body.error;
  if (res.status === 503 || code === "not_available") return t.noEmailSignIn;
  if (code === "bad_email") return t.badEmail;
  if (code === "code_expired" || code === "code_locked") return t.badCode;
  if (code === "too_soon") return t.tryAgain;
  return failText(t, res);
}

export function pickLang(saved, prefs) {
  if (CD_LANGS.includes(saved)) return saved;
  for (const p of prefs || []) {
    const c = String(p || "").slice(0, 2).toLowerCase();
    if (CD_LANGS.includes(c)) return c;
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
  let t = CD_STRINGS[lang];
  const say = (box, text, tone = "quiet") => box.replaceChildren(el("p", { class: `small ${tone}`, role: tone === "bad" ? "alert" : "status" }, text));
  const store = {
    get() { try { return savedSession(sessionStorage.getItem(SESSION_STORE)); } catch { return null; } },
    set(a) { try { sessionStorage.setItem(SESSION_STORE, JSON.stringify(a)); } catch {} },
    clear() { try { sessionStorage.removeItem(SESSION_STORE); } catch {} },
  };
  const ended = (res) => {
    if (res.status !== 401 || route(location.hash)) return false;
    store.clear();
    signIn(t.signInAgain);
    return true;
  };

  function langPicker() {
    const sel = $("lang");
    sel.setAttribute("aria-label", t.language);
    sel.replaceChildren(...CD_LANGS.map((c) => el("option", { value: c }, { en: "English", hi: "हिन्दी", te: "తెలుగు", ta: "தமிழ்", kn: "ಕನ್ನಡ" }[c])));
    sel.value = lang;
    sel.onchange = () => { lang = sel.value; t = CD_STRINGS[lang]; try { localStorage.setItem("hushmile-lang", lang); } catch {} document.documentElement.lang = lang; run(); };
    document.documentElement.lang = lang;
  }

  // The question form under one trip line.
  function askForm(r, line, slot, open) {
    const id = `q-${line.ref}`;
    const note = el("p", { class: "small", "aria-live": "polite" });
    const kind = el("select", { id: `${id}-kind`, name: "kind" }, ...KINDS.map((k) => el("option", { value: k }, t[`kind_${k}`])));
    const text = el("textarea", { id: `${id}-note`, name: "note", maxlength: "300", required: "" });
    const amount = el("input", { id: `${id}-amount`, name: "amount", inputmode: "decimal", autocomplete: "off", maxlength: "10" });
    const form = el("form", { class: "ask", onsubmit: (e) => {
      e.preventDefault();
      return busyWhile(e.submitter || form.querySelector("[type=submit]"), async () => {
        const body = disputeBody(authOf(r), line.ref, Object.fromEntries(new FormData(form).entries()));
        if (!body) { note.className = "small bad"; note.textContent = t.badDispute; return; }
        const res = await post("/client/company/dispute", body);
        if (ended(res)) return;
        if (res.status === 200) { note.className = "small good"; note.textContent = t.sent; return setTimeout(() => load(r), 800); }
        note.className = "small bad"; note.textContent = failText(t, { ...res, asked: "dispute" });
      });
    } },
      el("label", { for: `${id}-kind` }, t.kindLabel), kind,
      el("label", { for: `${id}-note` }, t.noteLabel), text,
      el("label", { for: `${id}-amount` }, t.amountLabel), amount,
      el("div", { class: "links" }, el("button", { type: "submit" }, t.send), el("button", { type: "button", class: "ghost", onclick: () => open(false) }, t.cancel)),
      note);
    slot.replaceChildren(form);
    kind.focus();
  }

  function lines(r, body) {
    const money = body.money === true;
    const openRefs = new Set(body.openRefs || []);
    const list = body.lines || [];
    if (!list.length) return [el("p", { class: "small" }, t.tripsNone)];
    const out = [];
    let month = "";
    for (const raw of list) {
      const l = lineView(t, raw, money, lang);
      const m = String(raw.day || "").slice(0, 7);
      if (m !== month) { month = m; out.push(el("h3", {}, fmt(t.monthTitle, { month: monthLabel(m, lang) }))); }
      const slot = el("div");
      const isOpen = openRefs.has(l.ref);
      const button = el("button", { type: "button", class: "ghost" }, t.ask);
      const open = (on) => { button.hidden = on; if (on) askForm(r, l, slot, open); else slot.replaceChildren(); };
      button.addEventListener("click", () => open(true));
      out.push(el("div", { class: "card" }, el("p", {}, el("b", {}, l.head)), el("p", { class: "small" }, l.km), l.money ? el("p", { class: "small" }, l.money) : null,
        isOpen ? el("p", { class: "small warn" }, t.openNow) : el("div", { class: "links" }, button), slot));
    }
    return out;
  }

  function disputes(body) {
    const money = body.money === true;
    const list = body.disputes || [];
    if (!list.length) return [el("p", { class: "small" }, t.disputesNone)];
    return list.map((d) => {
      const v = disputeView(t, d, money, lang);
      return el("div", { class: `card ${v.tone}` },
        el("p", {}, el("b", {}, v.kind), " · ", el("span", { class: `state ${v.tone}` }, v.state)),
        el("p", { class: "small" }, v.head),
        el("p", {}, v.said),
        v.claimed ? el("p", { class: "small" }, v.claimed) : null,
        v.billed ? el("p", { class: "small" }, v.billed) : null,
        v.answer ? el("p", {}, v.answer) : null,
        v.corrected ? el("p", { class: "small good" }, v.corrected) : null,
        v.link ? el("p", { class: "small" }, el("a", { href: v.link, target: "_blank", rel: "noopener noreferrer" }, t.slipLink)) : null);
    });
  }

  function budgets(body) {
    if (body.money !== true) return el("p", { class: "small" }, t.moneyHidden);
    const list = body.budgets || [];
    if (!list.length) return el("p", { class: "small" }, t.budgetsNone);
    return el("ul", { class: "list" }, ...list.map((b) => {
      const v = budgetView(t, b);
      return el("li", {}, el("b", {}, v.name), el("div", {}, v.line, " · ", el("span", { class: `state ${v.tone}` }, v.state)));
    }));
  }

  // Who to call about a trip question (the office's person, else the owner); nothing when none is set.
  function contactBox(c) {
    const v = contactView(t, c);
    if (!v) return null;
    return el("section", { id: "contact", class: "panel" }, el("p", {}, el("b", {}, v.line)),
      el("div", { class: "links" },
        v.call ? el("a", { href: v.call.href }, v.call.text) : null,
        v.mail ? el("a", { href: v.mail.href }, v.mail.text) : null));
  }

  async function load(r) {
    const box = $("out");
    say(box, t.loading);
    const res = await post("/client/company/disputes", authOf(r));
    if (ended(res)) return;
    if (res.status !== 200) { say(box, failText(t, res), "bad"); retryWhenOffline(res.status, box.firstChild, () => load(r)); return; }
    const b = res.body;
    box.replaceChildren(...[
      el("p", { class: "small" }, t.lead),
      contactBox(b.contact),
      el("section", { id: "questions", class: "panel" }, el("h2", {}, t.disputesTitle), ...disputes(b)),
      el("section", { id: "trips", class: "panel" }, el("h2", {}, t.tripsTitle), ...lines(r, b)),
      el("section", { id: "budgets", class: "panel" }, el("h2", {}, t.budgetsTitle), el("p", { class: "small" }, t.budgetsLead), budgets(b)),
    ].filter(Boolean));
  }

  // Sign in with a work email: the code comes by email; one sign-in for each company the person is listed at.
  function signIn(note = "") {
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
    document.title = t.title;
    $("privacy").textContent = t.privacy;
    const r = route(location.hash) || store.get();
    $("company-page").textContent = t.companyPage;
    $("company-page").href = companyPageLink(r);
    if (!r) return signIn();
    whoBar(r);
    if (!mayUse(r)) return say($("out"), t.nothingForRole, "bad");
    load(r);
  }
  langPicker();
  run();
  addEventListener("hashchange", run);
}
