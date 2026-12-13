// Company page (API 1.6.10): https://watch.hushmile.com/#m<key>.
// A standing link the travel office shares with a company client. No
// sign-in: the key in the link (sent only in a POST body) opens the
// company's trips for today and tomorrow, duty slips to sign, open bills and
// the monthly trip and safety report, until the office turns it off or it
// expires. No employee names or phone numbers are shown.
// Phase 1 (API corp116): with no key, people the office lists for the
// company sign in with a code sent to their work email (company.html), see
// what their role allows, sign many duty slips at once, and see incidents
// shared with them, the papers check, purchase orders and TDS. The sign-in
// stays in this tab only (sessionStorage) and ends after 12 hours.
import { LANGUAGES, pickLanguage, setLanguage, t, language } from "./hushmile-viewer.js";
import { LANGUAGE_INFO } from "./i18n.js";
import {
  companyBillLine, companyErrorWord, companyReportPdf, companySlipLine, companyTripLine, costCentreLines, monthText,
  packStrokes, pageKey, readCompany, readCompanyReport, readyToSign, reportFacts, reportRowLine, rupees, signCompanySlip, slipRows, w,
} from "./gaps114.js";
import {
  SESSION_STORE, SIGN_MANY_MAX, askCode, moneyLink, seesMoney, liveLink, seesLive, disputesLink, seesDisputes, checkCode, complianceRows, incidentLine, poLine, readMore, readSession, roleWord, signInWord, signOut, signSlips, tdsLine,
} from "./company116.js";

const $ = (id) => document.getElementById(id);
const key = pageKey(location.hash, "m");
// A company link that was cut short or mistyped: say so, never ask to sign in.
const brokenLink = !key && /^#m/.test(location.hash || "");
let account = key || brokenLink ? null : storedSession(); // a company sign-in when there is no link key
const cred = () => key || (account ? { session: account.session } : null);
const sees = (what) => !!key || !!(account && account.sees.includes(what));
let more = null; // the Phase 1 parts the role may see
let signingMany = null; // the slips being signed together
let codeSent = false;
let accounts = []; // more than one company for this email: pick one
let signinNote = "";
let signinTone = "";
let signinBusy = false;
let page = null; // the company page once read
let error = ""; // a page-wide error: not_found, off, expired, busy, fail
let loading = true;
let note = ""; // a short line above the page (signed, slip gone, sign failed)
let tone = "";
let signing = null; // the slip being signed
let strokes = [];
let month = "";
let report = null;
let reportError = "";
let reportLoading = false;

function saved() { try { return localStorage.getItem("hushmile-lang"); } catch { return null; } }
function storedSession() { try { return readSession(globalThis.sessionStorage.getItem(SESSION_STORE)); } catch { return null; } }
function keepSession(a) { try { a ? globalThis.sessionStorage.setItem(SESSION_STORE, JSON.stringify(a)) : globalThis.sessionStorage.removeItem(SESSION_STORE); } catch {} }

function li(line, button) {
  const el = document.createElement("li");
  el.append(Object.assign(document.createElement("span"), { textContent: line.left }));
  if (line.right) el.append(Object.assign(document.createElement("span"), { textContent: line.right, className: line.late ? "late" : "" }));
  if (button) el.append(button);
  return el;
}

function facts(el, rows) {
  el.replaceChildren(...rows.flatMap(([label, value, bad]) => [
    Object.assign(document.createElement("dt"), { textContent: label }),
    Object.assign(document.createElement("dd"), { textContent: value, className: bad ? "late" : "" }),
  ]));
}

function paint() {
  document.documentElement.lang = language();
  document.title = `Hushmile · ${w("coTitle")}`;
  $("title").textContent = w("coTitle");
  $("lang-label").textContent = t.language();
  $("privacy").textContent = t.privacy();
  $("note").textContent = page ? w("coNote") : "";
  $("retry").textContent = w("coRetry");
  $("report-retry").textContent = w("coRetry");

  const signedOut = !key && !account && !brokenLink;
  paintSignIn(signedOut);
  const fatal = !page && !!error && !signedOut;
  $("msg").textContent = signedOut ? (note ? w(note) : "") : loading && !page ? w("coLoading") : fatal ? w(companyErrorWord(error)) : note ? w(note) : "";
  $("msg").className = `msg ${fatal ? "bad" : tone}`;
  // A retry only helps when the network or the day's limit was the problem.
  $("retry-row").hidden = !(fatal && (error === "fail" || error === "busy"));

  const show = !!page && !signing && !signingMany;
  $("head").hidden = !show;
  for (const [id, what] of [["trips", "trips"], ["slips", "slips"], ["bills", "invoices"], ["report", "report"]]) $(id).hidden = !show || !sees(what);
  for (const [id, what] of [["incidents", "incidents"], ["papers", "compliance"], ["pos", "pos"], ["tds", "tds"]]) $(id).hidden = !show || !sees(what) || !more || !more[what === "compliance" ? "compliance" : what];
  $("signing").hidden = !page || (!signing && !signingMany);
  if (!page) return;

  $("who-row").hidden = !account;
  $("money-row").hidden = !seesMoney(sees);
  $("money-link").href = moneyLink(key);
  $("money-link").textContent = w("coMoneyLink");
  $("live-row").hidden = !seesLive(sees);
  $("live-link").href = liveLink(key);
  $("live-link").textContent = w("coLiveLink");
  $("disputes-row").hidden = !seesDisputes(sees);
  $("disputes-link").href = disputesLink(key);
  $("disputes-link").textContent = w("coDisputesLink");
  if (account) {
    $("who").textContent = w("coSignedInAs", { role: roleWord(account.role) });
    $("sign-out").textContent = w("coSignOut");
  }

  $("agency").textContent = page.agency;
  $("customer").textContent = page.customer;
  $("owed-label").textContent = w("coOwed");
  $("owed").textContent = rupees(page.owed);

  $("trips-title").textContent = w("coTrips");
  $("trips-none").textContent = w("coNoTrips");
  $("trips-none").hidden = page.trips.length > 0;
  $("trip-list").replaceChildren(...page.trips.map((trip) => li(companyTripLine(trip, page.today))));

  $("slips-title").textContent = page.slips.length ? `${w("coSlips")} (${page.slips.length})` : w("coSlips");
  $("slips-none").textContent = w("coNoSlips");
  $("slips-none").hidden = page.slips.length > 0;
  const canSign = sees("sign");
  $("slip-list").replaceChildren(...page.slips.map((slip) => {
    if (!canSign) return li(companySlipLine(slip));
    const open = Object.assign(document.createElement("button"), { type: "button", className: "act", textContent: w("coReview") });
    open.addEventListener("click", () => startSigning(slip));
    return li(companySlipLine(slip), open);
  }));
  $("sign-all-row").hidden = !canSign || page.slips.length < 2;
  $("sign-all").textContent = w("coSignAll", { n: Math.min(page.slips.length, SIGN_MANY_MAX) });

  if (more) paintMore();

  $("bills-title").textContent = w("coBills");
  $("bills-none").textContent = w("coNoBills");
  $("bills-none").hidden = page.invoices.length > 0;
  $("bill-list").replaceChildren(...page.invoices.map((v) => li(companyBillLine(v))));

  $("report-title").textContent = w("coReport");
  $("months").replaceChildren(...page.months.map((m) => {
    const b = Object.assign(document.createElement("button"), { type: "button", className: "quiet", textContent: monthText(m) });
    b.setAttribute("aria-pressed", String(m === month));
    b.addEventListener("click", () => loadReport(m));
    return b;
  }));
  $("report-msg").textContent = reportLoading ? w("coReportLoading") : reportError ? w(reportError === "fail" ? "coReportFail" : companyErrorWord(reportError)) : report && !report.trips ? w("coNoReportTrips") : "";
  $("report-msg").className = `msg ${reportError ? "bad" : ""}`;
  $("report-retry-row").hidden = !(reportError === "fail" || reportError === "busy");
  $("report-body").hidden = !report || reportLoading;
  if (report) {
    facts($("report-facts"), reportFacts(report));
    $("report-rules").textContent = w("coRuleNote");
    $("report-rules").hidden = report.nightRules !== true;
    const cc = costCentreLines(report);
    const named = cc.length > 1 || (cc.length === 1 && cc[0].left !== w("coNoCostCentre"));
    $("cc-title").textContent = w("coRCostCentres");
    $("cc-title").hidden = !named;
    $("cc-list").replaceChildren(...(named ? cc.map((c) => li(c)) : []));
    $("row-list").replaceChildren(...report.rows.slice(0, 500).map((r) => li(reportRowLine(r))));
    $("pdf").textContent = w("stPdf");
    $("pdf").hidden = !report.trips;
  }

  if (signing || signingMany) {
    $("slip-head").textContent = signingMany ? w("coSignManyTitle", { n: signingMany.length }) : w("slipTitle");
    $("slip-lead").textContent = signingMany ? w("coSignManyLead") : w("slipLead");
    if (signingMany) {
      const km = Math.round(signingMany.reduce((sum, x) => sum + (Number(x.km) || 0), 0) * 10) / 10;
      facts($("slip-facts"), [[w("coSlipsCount"), String(signingMany.length), false], [w("coSlipsKm"), w("coKm", { n: km }), false], ...signingMany.slice(0, 50).map((x) => { const l = companySlipLine(x); return [l.left, l.right, false]; })]);
    } else facts($("slip-facts"), slipRows(signing).map(([l, v]) => [l, v, false]));
    $("name-label").textContent = w("slipName");
    $("pad-label").textContent = w("slipSignHere");
    $("back").textContent = w("coBack");
    $("clear").textContent = w("slipClear");
    $("sign").textContent = w("slipSign");
    $("no-photo").textContent = w("slipNoPhoto");
  }
}

function paintSignIn(open) {
  $("signin").hidden = !open;
  if (!open) return;
  $("signin-title").textContent = w("coSignInTitle");
  $("signin-lead").textContent = w("coSignInLead");
  $("email-label").textContent = w("coEmail");
  $("send-code").textContent = w("coSendCode");
  $("code-box").hidden = !codeSent;
  $("code-label").textContent = w("coCode");
  $("check-code").textContent = w("coSignIn");
  $("resend").textContent = w("coResend");
  $("send-code").disabled = signinBusy;
  $("check-code").disabled = signinBusy;
  $("signin-msg").textContent = signinNote ? w(signinNote) : "";
  $("signin-msg").className = `msg ${signinTone}`;
  $("pick-title").textContent = w("coPickCompany");
  $("pick-title").hidden = accounts.length < 2;
  $("pick-list").replaceChildren(...(accounts.length < 2 ? [] : accounts.map((a) => {
    const b = Object.assign(document.createElement("button"), { type: "button", className: "act", textContent: w("coPickOpen") });
    b.addEventListener("click", () => useAccount(a));
    return li({ left: [a.customer, a.agency].filter(Boolean).join(" · "), right: roleWord(a.role) }, b);
  })));
  $("signin-help").textContent = w("coSignInHelp");
}

function paintMore() {
  $("incidents-title").textContent = w("coIncidents");
  $("incidents-none").textContent = w("coNoIncidents");
  const inc = more.incidents || [];
  $("incidents-none").hidden = inc.length > 0;
  $("incident-list").replaceChildren(...inc.map((i) => li(incidentLine(i))));

  $("papers-title").textContent = w("coPapers");
  const rows = complianceRows(more.compliance);
  $("papers-lead").textContent = !more.compliance || !more.compliance.kinds.length ? w("coPapersNone") : rows.length ? w("coPapersLead") : w("coPapersNoOne");
  facts($("papers-facts"), rows);

  $("pos-title").textContent = w("coPos");
  $("pos-none").textContent = w("coNoPos");
  const pos = more.pos || [];
  $("pos-none").hidden = pos.length > 0;
  $("po-list").replaceChildren(...pos.map((p) => li(poLine(p))));

  $("tds-title").textContent = more.tds && more.tds.fy ? w("coTdsTitle", { fy: more.tds.fy }) : w("coTds");
  const qs = (more.tds && more.tds.quarters) || [];
  $("tds-none").textContent = w("coNoTds");
  $("tds-none").hidden = qs.length > 0;
  $("tds-list").replaceChildren(...qs.map((q) => li(tdsLine(q))));
}

function fillLanguages() {
  const select = $("lang");
  select.replaceChildren(...["system", ...LANGUAGES].map((code) => Object.assign(document.createElement("option"), { value: code, textContent: code === "system" ? t.languageSystem() : LANGUAGE_INFO[code].label })));
  select.value = saved() || "system";
}

async function load() {
  if (!cred()) { loading = false; page = null; if (brokenLink) error = "not_found"; return paint(); }
  loading = true;
  error = "";
  paint();
  const got = await readCompany(cred());
  loading = false;
  if (got.error === "sign_in" && account) return endSession("coSignInAgain");
  if (got.error) {
    // A link that went off or expired takes the page with it.
    if (got.error !== "fail" && got.error !== "busy") page = null;
    if (!page) error = got.error;
    else { note = "coFail"; tone = "bad"; }
    return paint();
  }
  page = got;
  error = "";
  if (!month || !page.months.includes(month)) month = page.months[0] || "";
  paint();
  if (month && sees("report")) loadReport(month);
  loadMore();
}

async function loadMore() {
  if (!["incidents", "compliance", "pos", "tds"].some(sees)) { more = null; return; }
  const got = await readMore(cred());
  if (got.error === "sign_in" && account) return endSession("coSignInAgain");
  more = got.error ? null : got;
  paint();
}

// ---- Sign-in for people the office lists for the company (corp116) ----
function endSession(word = "") {
  if (account) signOut(account.session);
  account = null;
  keepSession(null);
  page = null;
  more = null;
  report = null;
  signing = null;
  signingMany = null;
  codeSent = false;
  accounts = [];
  signinNote = word;
  signinTone = word && word !== "coSignedOut" ? "bad" : "good";
  note = "";
  paint();
}

function useAccount(a) {
  account = a;
  keepSession(a);
  accounts = [];
  codeSent = false;
  signinNote = "";
  $("code").value = "";
  load();
}

async function sendCode() {
  signinBusy = true;
  paint();
  const got = await askCode($("email").value, language());
  signinBusy = false;
  if (got.error) { signinNote = signInWord(got.error); signinTone = "bad"; return paint(); }
  codeSent = true;
  signinNote = "coCodeSent";
  signinTone = "good";
  paint();
}

async function checkTheCode() {
  signinBusy = true;
  paint();
  const got = await checkCode($("email").value, $("code").value);
  signinBusy = false;
  if (got.error) { signinNote = signInWord(got.error); signinTone = "bad"; return paint(); }
  if (got.accounts.length === 1) return useAccount(got.accounts[0]);
  accounts = got.accounts;
  signinNote = "";
  paint();
}
$("send-code").addEventListener("click", sendCode);
$("resend").addEventListener("click", sendCode);
$("check-code").addEventListener("click", checkTheCode);
$("sign-out").addEventListener("click", () => endSession("coSignedOut"));

async function loadReport(m) {
  month = m;
  reportLoading = true;
  reportError = "";
  paint();
  const got = await readCompanyReport(cred(), m);
  if (m !== month) return; // another month was picked meanwhile
  reportLoading = false;
  if (got.error) {
    if (got.error === "sign_in" && account) return endSession("coSignInAgain");
    if (got.error === "off" || got.error === "expired" || got.error === "not_found") { page = null; error = got.error; report = null; }
    else { reportError = got.error; report = null; }
  } else {
    report = got;
  }
  paint();
}

// ---- Signing a duty slip (the pad as on the signing page) ----
const pad = $("pad");

function startSigning(slip) {
  signing = slip;
  strokes = [];
  note = "";
  $("name").value = "";
  paint();
  fitPad();
  $("slip-head").scrollIntoView({ block: "start" });
}

function startSigningAll() {
  signingMany = page.slips.slice(0, SIGN_MANY_MAX);
  signing = null;
  strokes = [];
  note = "";
  $("name").value = "";
  paint();
  fitPad();
  $("slip-head").scrollIntoView({ block: "start" });
}
$("sign-all").addEventListener("click", startSigningAll);

function stopSigning(msg = "", kind = "") {
  signing = null;
  signingMany = null;
  strokes = [];
  note = msg;
  tone = kind;
  paint();
}

function fitPad() {
  const r = pad.getBoundingClientRect();
  const dpr = globalThis.devicePixelRatio || 1;
  pad.width = Math.round(r.width * dpr);
  pad.height = Math.round(r.height * dpr);
  redraw();
}

function redraw() {
  const ctx = pad.getContext("2d");
  const dpr = globalThis.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, pad.width, pad.height);
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#10243a";
  for (const st of strokes) {
    ctx.beginPath();
    st.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (st.length === 1) ctx.lineTo(st[0][0] + 0.1, st[0][1]);
    ctx.stroke();
  }
}

let drawing = null;
const at = (e) => { const r = pad.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
pad.addEventListener("pointerdown", (e) => { pad.setPointerCapture(e.pointerId); drawing = [at(e)]; strokes.push(drawing); redraw(); });
pad.addEventListener("pointermove", (e) => { if (!drawing) return; drawing.push(at(e)); redraw(); });
for (const ev of ["pointerup", "pointercancel", "pointerleave"]) pad.addEventListener(ev, () => { drawing = null; });
$("clear").addEventListener("click", () => { strokes = []; redraw(); });
$("back").addEventListener("click", () => stopSigning());

$("sign").addEventListener("click", async () => {
  const r = pad.getBoundingClientRect();
  const packed = packStrokes(strokes, r.width || 1, r.height || 1);
  const name = $("name").value;
  if (!readyToSign(name, packed)) { note = "slipNeedMore"; tone = "bad"; $("msg").textContent = w(note); $("msg").className = "msg bad"; return; }
  $("sign").disabled = true;
  if (signingMany) {
    const many = await signSlips(cred(), signingMany.map((x) => x.id), name, packed);
    $("sign").disabled = false;
    if (many.error === "need_more") { note = "slipNeedMore"; tone = "bad"; $("msg").textContent = w(note); $("msg").className = "msg bad"; return; }
    if (many.error === "sign_in" && account) return endSession("coSignInAgain");
    if (many.error === "off" || many.error === "expired") { signingMany = null; page = null; error = many.error; return paint(); }
    if (many.error) { note = "slipFail"; tone = "bad"; $("msg").textContent = w(note); $("msg").className = "msg bad"; return; }
    const done = new Set(many.signed);
    page.slips = page.slips.filter((x) => !done.has(x.id));
    stopSigning(many.skipped.length ? "coSignedSome" : "coSignedAll", many.skipped.length ? "bad" : "good");
    if (many.skipped.length) return load();
    return;
  }
  const got = await signCompanySlip(cred(), signing.id, name, packed);
  $("sign").disabled = false;
  if (!got.error) { page.slips = page.slips.filter((s) => s.id !== signing.id); stopSigning("coSigned", "good"); return; }
  if (got.error === "need_more") { note = "slipNeedMore"; tone = "bad"; $("msg").textContent = w(note); $("msg").className = "msg bad"; return; }
  if (got.error === "signed" || got.error === "gone") { stopSigning(got.error === "signed" ? "coSigned" : "coSlipGone", got.error === "signed" ? "good" : "bad"); return load(); }
  if (got.error === "sign_in" && account) return endSession("coSignInAgain");
  if (got.error === "off" || got.error === "expired") { signing = null; page = null; error = got.error; return paint(); }
  note = "slipFail";
  tone = "bad";
  $("msg").textContent = w(note);
  $("msg").className = "msg bad";
});

$("retry").addEventListener("click", () => load());
$("report-retry").addEventListener("click", () => month && loadReport(month));

$("pdf").addEventListener("click", async () => {
  $("pdf").disabled = true;
  const blob = await companyReportPdf(cred(), month);
  $("pdf").disabled = false;
  if (!blob) { reportError = "fail"; return paint(); }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `trip-safety-report-${month}.pdf`;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
});

$("lang").addEventListener("change", () => {
  const choice = $("lang").value;
  try { choice === "system" ? localStorage.removeItem("hushmile-lang") : localStorage.setItem("hushmile-lang", choice); } catch {}
  setLanguage(pickLanguage(choice === "system" ? null : choice, navigator.languages || [navigator.language]));
  fillLanguages();
  paint();
});
addEventListener("resize", () => { if (signing || signingMany) fitPad(); });
addEventListener("hashchange", () => location.reload());

setLanguage(pickLanguage(saved(), navigator.languages || [navigator.language]));
fillLanguages();
paint();
load();
