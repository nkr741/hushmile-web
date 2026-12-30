// Hushmile 1.1.3 public checks, no sign-in (watch.hushmile.com/check.html):
//   #i<id>            is this invoice genuine and unchanged (with the amount on the paper)
//   #c<sticker>[.sig] is this my cab (vehicle sticker; distance worked out in this browser).
//                     The 1.1.4 windshield QR is watch.hushmile.com/v?t=<sticker>.<sig> (v.html moves it here).
//   #k<tour>.<code>   back at the vehicle (self check-in at a tour halt)
//   #q<key>           a quote from the agency
//   #r<dropkey>       rate the trip (from the passenger's drop-off link); after a
//                     5-star rating of a trip that reached safely, the agency's
//                     Google review link (app 1.1.5)
//   #b<id>            is this duty slip genuine and unchanged (1.1.4)
//   #p<proof>         is this verified trip genuine (the app's "Share verified trip";
//                     verify.html#<proof> moves it here)
// The pure rules below are exported for the tests (test/check_test.mjs).
import { checkReplayFile, routeSketch } from "./replay1214.js";
import { CHECK_LANGS, CHECK_STRINGS } from "./check-i18n.js";
import { readKeys, rememberKey, PASS_KEYS, readFamilyKeys } from "./passkeys.js";
import { plateText } from "./plate.js";
import { withDeadline } from "./net1214.js";
export { readKeys, rememberKey, PASS_KEYS };

export const API = "https://api.hushmile.com/v1";
export const NEAR_METRES = 300;

/** Which check a link opens. */
export function route(hash) {
  const h = String(hash || "").replace(/^#/, "");
  let m;
  if ((m = /^i([A-Za-z0-9_-]{22})$/.exec(h))) return { kind: "invoice", id: m[1] };
  if ((m = /^c([A-Za-z0-9_-]{22}(?:\.[A-Za-z0-9_-]{16})?)$/.exec(h))) return { kind: "cab", sticker: m[1] };
  if ((m = /^k([0-9a-f]{32})\.([A-Za-z0-9_-]{22})$/.exec(h))) return { kind: "checkin", tour: m[1], code: m[2] };
  if ((m = /^q([A-Za-z0-9_-]{24})$/.exec(h))) return { kind: "quote", key: m[1] };
  if ((m = /^r([0-9a-f]{32})$/.exec(h))) return { kind: "rate", key: m[1] };
  if ((m = /^b([A-Za-z0-9_-]{22})$/.exec(h))) return { kind: "slip", id: m[1] };
  if ((m = /^p([A-Za-z0-9_-]{20,3000}\.[A-Za-z0-9_-]{86})$/.exec(h))) return { kind: "proof", token: m[1] };
  return null;
}

/** Great-circle distance in metres (same as the server's cabMetres). */
export function metres(lat1, lng1, lat2, lng2) {
  const r = 6371000, rad = Math.PI / 180;
  const p1 = lat1 * rad, p2 = lat2 * rad, dp = (lat2 - lat1) * rad, dl = (lng2 - lng1) * rad;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

/** The cab verdict (mirrors the server's cabVerdict). */
export function cabVerdict(state, m, located, near = NEAR_METRES) {
  if (state === "check_distance") return !located ? "amber" : m <= near ? "green" : "red";
  if (state === "red" || state === "amber") return state;
  return "none";
}

/** Rupees from paise, Indian grouping. */
export function rupees(paise) {
  const v = Number(paise || 0) / 100;
  return "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
}
export function rupeesPlain(r) {
  const v = Number(r || 0);
  return "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
}

/** Invoice state -> tone, title, body. */
export function invoiceView(t, v) {
  const agency = v.name || "", number = v.number || "", day = dayText(v.day || "");
  switch (v.state) {
    case "matches": return { tone: "good", title: t.invMatches, body: t.invMatchesBody({ agency, number, day }) };
    case "corrected": return { tone: "warn", title: t.invCorrected, body: t.invCorrectedBody({ list: (v.creditNotes || []).map((c) => `${c.number} (${c.day}, ${rupees(c.amount)})`).join("; "), payable: rupees(v.payable) }) };
    case "cancelled": return { tone: "quiet", title: t.invCancelled, body: t.invCancelledBody };
    case "does_not_match": return { tone: "bad", title: t.invNoMatch, body: v.reason === "amount" ? t.invAmount({ claimed: rupees(v.claimed), total: rupees(v.total) }) : v.reason === "missing" ? t.invMissing : v.reason === "trip" ? t.invTrip : t.invChanged };
    case "broken": return { tone: "bad", title: t.invBroken, body: t.invBrokenBody };
    default: return { tone: "bad", title: t.invUnknown, body: t.invUnknownBody };
  }
}

// 1.1.4: dates and times as everywhere in Hushmile: "11 Jan 2027", "8:30 am"
// (India time, English month, lowercase am/pm in every language).
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function dayText(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ""));
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(ymd || "");
}
export function timeText(ms) {
  if (!ms) return "";
  const d = new Date(Number(ms) + 330 * 60000);
  const h = d.getUTCHours(), mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${h % 12 === 0 ? 12 : h % 12}:${mm}\u00A0${h >= 12 ? "pm" : "am"}`;
}
export function stampText(ms) {
  if (!ms) return "";
  const d = new Date(Number(ms) + 330 * 60000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${timeText(ms)}`;
}

/** A verified trip's facts as [label, value] rows (only what the record holds). */
export function proofFacts(t, s) {
  const rows = [];
  if (s.company) rows.push([t.prCompany, String(s.company)]);
  if (s.vehicle) rows.push([t.prVehicle, plateText(s.vehicle)]);
  if (s.driver) rows.push([t.prDriver, String(s.driver)]);
  if (s.from || s.to) rows.push([t.prRoute, `${s.from || ""} → ${s.to || ""}`]);
  if (s.started) rows.push([t.prStarted, stampText(s.started)]);
  if (s.arrived) rows.push([t.prArrived, stampText(s.arrived)]);
  if (typeof s.km === "number") rows.push([t.prKm, s.kmSource === "road" ? t.prKmRoad({ km: s.km }) : t.prKmGps({ km: s.km })]);
  rows.push([t.prDrop, s.dropChecked ? t.prDropYes : t.prDropNo]);
  if (s.issued) rows.push([t.prIssued, stampText(s.issued)]);
  return rows;
}

/** Duty slip state -> tone, title, body. */
export function slipView(t, v) {
  switch (v.state) {
    case "matches": return { tone: "good", title: t.slMatches, body: t.slMatchesBody({ agency: v.name || "", ref: v.ref || "" }) };
    case "does_not_match": return { tone: "bad", title: t.invNoMatch, body: v.reason === "trip" ? t.slTripBody : v.reason === "missing" ? t.slMissing : t.slChanged };
    case "broken": return { tone: "bad", title: t.invBroken, body: t.slBrokenBody };
    default: return { tone: "bad", title: t.slUnknown, body: t.slUnknownBody };
  }
}

/** The facts of a sealed duty slip, label and value, in order. */
export function slipFacts(t, v) {
  const km = (x) => (x == null ? "–" : Number(x).toLocaleString("en-IN"));
  const rows = [[t.slDay, dayText(v.day)], [t.slCustomer, v.customer || "–"], [t.slVehicle, plateText(v.vehicle) || "–"], [t.slDriver, v.driver || "–"],
    [t.slStart, timeText(v.startAt) || "–"], [t.slEnd, timeText(v.endAt) || "–"]];
  if (v.odoStart != null || v.odoEnd != null) rows.push([t.slOdo, `${km(v.odoStart)} → ${km(v.odoEnd)}`]);
  rows.push([t.slKm, `${km(v.km || 0)} km`], [t.slHours, `${Number(v.hours || 0)} h`]);
  for (const c of v.charges || []) rows.push([t.lineKinds[c.kind] || c.kind, rupeesPlain(c.amount)]);
  return rows;
}

/** Cab state -> tone, title, body (verdict from cabVerdict). */
export function cabView(t, v, verdict, m) {
  const plate = plateText(v.plate), driver = v.driver || "";
  if (v.state === "unknown") return { tone: "bad", title: t.cabUnknown, body: t.cabUnknownBody, alarm: true };
  if (v.state === "registered") return { tone: "quiet", title: t.cabRegistered({ plate }), body: t.cabRegisteredBody({ agency: v.agency || "" }) };
  if (v.state === "red") return { tone: "bad", title: t.cabRed, body: t.cabRedBody({ plate, booked: (v.booked || []).map(plateText).join(", ") }), alarm: true };
  if (v.state === "amber") return { tone: "warn", title: t.cabAmber, body: t.cabOffline({ plate, driver }) };
  if (verdict === "green") return { tone: "good", title: t.cabGreen, body: t.cabGreenBody({ plate, driver, ref: v.ref || "" }) };
  if (verdict === "red") return { tone: "bad", title: t.cabRed, body: t.cabFar({ plate, metres: Math.round(m) }), alarm: true };
  return { tone: "warn", title: t.cabAmber, body: t.cabNoLoc({ plate, driver }) };
}

/** 1.1.4: what anyone at the windshield sees about the vehicle now. */
export function cabNowText(t, v) {
  const n = v.now || {};
  if (!n.active) return t.cabNowIdle;
  return n.state === "to_pickup" ? t.cabNowPickup({ driver: n.driver || "" }) : t.cabNowTrip({ driver: n.driver || "" });
}

/** 1.1.4: the family's trip link held in this browser, if any. */
export function cabFamilyView(t, v) {
  const plate = plateText(v.plate);
  if (v.family === "match") return { tone: "good", title: t.cabFamMatch, body: t.cabFamMatchBody({ plate }) };
  if (v.family === "other") return { tone: "bad", title: t.cabFamOther, body: t.cabFamOtherBody({ plate, booked: (v.familyBooked || []).map(plateText).join(", ") }), alarm: true };
  return null;
}

/** App 1.1.5: the agency's Google review link, only an https link on
 * Google's own review hosts (the server checks the same). Else null. */
export function reviewLinkOK(raw) {
  let u;
  try { u = new URL(String(raw || "").trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase(), path = u.pathname;
  if (["g.page", "maps.app.goo.gl", "search.google.com", "maps.google.com"].includes(host)) return path.length > 1 ? u.href : null;
  if (["google.com", "www.google.com", "google.co.in", "www.google.co.in"].includes(host)) return path === "/maps" || path.startsWith("/maps/") ? u.href : null;
  return null;
}

/** Whether a rating earns the review button: 5 stars for the driver and
 * the trip (the server also checks that the trip reached safely). */
export function fiveStars(mine) {
  return !!mine && mine.driverStars === 5 && mine.tripStars === 5;
}

/** The answer of POST /rate/review -> the link to offer, or null. */
export function reviewOffer(res) {
  if (!res || res.status !== 200 || !res.body || res.body.offer !== true) return null;
  const link = reviewLinkOK(res.body.link);
  return link ? { link, agency: String(res.body.agency || "") } : null;
}

export function pickLang(saved, prefs) {
  if (CHECK_LANGS.includes(saved)) return saved;
  for (const p of prefs || []) {
    const c = String(p || "").slice(0, 2).toLowerCase();
    if (CHECK_LANGS.includes(c)) return c;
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

function b64(s) { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }

/** Ed25519 check of the invoice record in this browser (WebCrypto or TweetNaCl). */
export async function checkSignature(v) {
  if (!v || !v.key || !v.record || !v.sig) return null;
  const key = b64(v.key), rec = b64(v.record), sig = b64(v.sig);
  try {
    const k = await crypto.subtle.importKey("raw", key, { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "Ed25519" }, k, sig, rec);
  } catch {}
  const nacl = globalThis.nacl;
  if (nacl && nacl.sign && nacl.sign.detached) return nacl.sign.detached.verify(rec, sig, key);
  return null;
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
  let t = CHECK_STRINGS[lang];
  const out = $("out");
  const clock = (ms) => stampText(ms);
  const dayOf = (ms) => stampText(ms).split(",")[0];
  const card = (v) => el("section", { class: `card ${v.tone}${v.alarm ? " alarm" : ""}`, role: v.tone === "bad" ? "alert" : "status" }, el("h2", {}, v.title), el("p", {}, v.body));
  const say = (text, tone = "quiet") => { out.replaceChildren(card({ tone, title: t.title, body: text })); };
  const failText = (r) => (r.status === 0 ? t.offline : r.status === 429 ? t.busy : t.badLink);

  function langPicker() {
    const sel = $("lang");
    sel.replaceChildren(...CHECK_LANGS.map((c) => el("option", { value: c }, { en: "English", hi: "हिन्दी", te: "తెలుగు", ta: "தமிழ்", kn: "ಕನ್ನಡ" }[c])));
    sel.value = lang;
    sel.onchange = () => { lang = sel.value; t = CHECK_STRINGS[lang]; try { localStorage.setItem("hushmile-lang", lang); } catch {} document.documentElement.lang = lang; run(); };
    document.documentElement.lang = lang;
  }

  async function invoice(r, amount) {
    say(t.loading);
    const body = { id: r.id };
    if (amount != null) body.amount = amount;
    const res = await post("/invoice/verify", body);
    if (res.status !== 200) return say(failText(res), "warn");
    const v = res.body;
    document.title = t.invTitle;
    const parts = [card(invoiceView(t, v))];
    if (v.number) {
      const facts = el("dl", { class: "facts" },
        el("dt", {}, t.invNumber), el("dd", {}, v.number), el("dt", {}, t.invDay), el("dd", {}, dayText(v.day || "")),
        el("dt", {}, t.invBuyer), el("dd", {}, v.buyer || "–"), el("dt", {}, t.invTaxable), el("dd", {}, rupees(v.taxable)),
        el("dt", {}, t.invTax({ rate: v.rate || 0 })), el("dd", {}, rupees(v.tax)),
        ...(v.roundOff ? [el("dt", {}, t.invRoundOff), el("dd", {}, rupees(v.roundOff))] : []),
        el("dt", {}, t.invTotal), el("dd", { class: "big" }, rupees(v.total)));
      parts.push(facts);
      if ((v.lines || []).length) parts.push(el("h3", {}, t.invLines), el("ul", {}, ...(v.lines || []).map((l) => el("li", {}, `${t.lineKinds[l.kind] || l.kind}: ${rupees(l.amount)}`))));
      if ((v.trips || []).length) parts.push(el("h3", {}, t.invTrips), el("ul", {}, ...(v.trips || []).map((x) => el("li", {}, t.invTripLine({ ref: x.ref || "", start: x.start ? clock(x.start) : "", end: x.end ? clock(x.end) : "", km: x.km || 0, src: x.kmFrom === "odometer" ? t.invOdo : t.invGps })))));
      parts.push(el("p", { class: v.chain === "ok" ? "small good" : "small bad" }, v.chain === "ok" ? t.invChainOk : t.invChainBroken));
      const sig = await checkSignature(v);
      if (sig != null) parts.push(el("p", { class: sig ? "small good" : "small bad" }, sig ? t.invSigOk : t.invSigBad));
      const input = el("input", { id: "amount", inputmode: "decimal", "aria-label": t.invAmountAsk, placeholder: "0" });
      parts.push(el("form", { class: "row", onsubmit: (e) => { e.preventDefault(); const a = Number(String(input.value).replace(/[,₹\s]/g, "")); if (a > 0 && isFinite(a)) invoice(r, a); } }, el("label", { for: "amount" }, t.invAmountAsk), input, el("button", { type: "submit" }, t.invAmountCheck)));
    }
    parts.push(el("p", { class: "small" }, t.invPrivacy));
    out.replaceChildren(...parts);
  }

  async function slip(r) {
    say(t.loading);
    const res = await post("/slip/verify", { id: r.id });
    if (res.status !== 200) return say(failText(res), "warn");
    const v = res.body;
    document.title = t.slTitle;
    const parts = [card(slipView(t, v))];
    if (v.state === "matches" || v.state === "does_not_match") {
      if (v.day) parts.push(el("dl", { class: "facts" }, ...slipFacts(t, v).flatMap(([k, x]) => [el("dt", {}, k), el("dd", {}, x)])));
      parts.push(el("p", { class: "small" }, v.signed ? t.slSigned({ name: v.signer || "", time: stampText(v.signedAt) }) : t.slNotSigned));
      if (v.signedLater) parts.push(el("p", { class: "small" }, t.slSignedLater({ time: stampText(v.signedLater) })));
      const sig = await checkSignature(v);
      if (sig != null) parts.push(el("p", { class: sig ? "small good" : "small bad" }, sig ? t.invSigOk : t.invSigBad));
      if (v.invoice && v.invoice.id) parts.push(el("div", { class: "links" }, el("a", { class: "btn", href: `#i${v.invoice.id}` }, t.slInvoice({ number: v.invoice.number || "" }))));      parts.push(...replayCheck(v.route));
    }
    parts.push(el("p", { class: "small" }, t.slPrivacy));
    out.replaceChildren(...parts);
  }

  // API 1.6.17: a saved trip replay file against the sealed route fingerprint.
  // The file is read on this phone only; nothing is sent.
  function replayCheck(fingerprint) {
    if (!/^[0-9a-f]{64}$/i.test(String(fingerprint || ""))) return [];
    const result = el("div", { "aria-live": "polite" });
    const input = el("input", { type: "file", id: "replay-file", accept: ".svg,image/svg+xml" });
    input.addEventListener("change", async () => {
      const f = input.files && input.files[0];
      if (!f) return;
      if (f.size > 200000) return result.replaceChildren(card({ tone: "bad", title: t.rpNotFile, body: "" }));
      const got = await checkReplayFile(await f.text(), fingerprint);
      if (got.state === "not_file") return result.replaceChildren(card({ tone: "bad", title: t.rpNotFile, body: "" }));
      if (got.state !== "matches") return result.replaceChildren(card({ tone: "bad", title: t.rpNoMatch, body: "" }));
      const kids = [card({ tone: "good", title: t.rpMatch, body: "" })];
      const sk = routeSketch(got.core);
      if (sk) {
        const NS = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(NS, "svg");
        svg.setAttribute("viewBox", `0 0 ${sk.w} ${sk.h}`);
        svg.setAttribute("role", "img");
        svg.setAttribute("aria-label", t.rpDrawn);
        svg.style.width = "100%";
        svg.style.height = "auto";
        for (const [x1, y1, x2, y2, gap] of sk.segs) {
          const l = document.createElementNS(NS, "line");
          for (const [k, v] of Object.entries({ x1, y1, x2, y2 })) l.setAttribute(k, v.toFixed(1));
          l.setAttribute("stroke", gap ? "#965800" : "#0a6cd6");
          l.setAttribute("stroke-width", "5");
          l.setAttribute("stroke-linecap", "round");
          if (gap) l.setAttribute("stroke-dasharray", "8 8");
          svg.append(l);
        }
        for (const [[cx, cy], fill] of [[sk.start, "#047655"], [sk.end, "#be2836"]]) {
          const c = document.createElementNS(NS, "circle");
          c.setAttribute("cx", cx.toFixed(1)); c.setAttribute("cy", cy.toFixed(1)); c.setAttribute("r", "9"); c.setAttribute("fill", fill);
          svg.append(c);
        }
        kids.push(svg, el("p", { class: "small" }, t.rpDrawn));
      }
      result.replaceChildren(...kids);
    });
    return [
      el("h3", {}, t.rpRoute),
      el("p", { class: "small" }, `${String(fingerprint).slice(0, 12)}…`),
      el("div", { class: "row" }, el("label", { for: "replay-file" }, t.rpAsk), input),
      el("p", { class: "small" }, t.rpPick),
      result,
    ];
  }

  async function proof(r) {
    document.title = t.prTitle;
    say(t.loading);
    const res = await post("/proof/verify", { token: r.token });
    if (res.status !== 200) {
      // Offline or busy: keep a way forward on the page.
      out.replaceChildren(card({ tone: "bad", title: t.prTitle, body: failText(res) }), el("div", { class: "links" }, el("button", { type: "button", onclick: () => proof(r) }, t.prTry)));
      return;
    }
    if (res.body.valid !== true || !res.body.summary) return out.replaceChildren(card({ tone: "bad", title: t.prInvalid, body: t.prInvalidBody }));
    out.replaceChildren(
      card({ tone: "good", title: t.prValid, body: t.prValidBody }),
      el("dl", { class: "facts" }, ...proofFacts(t, res.body.summary).flatMap(([k, x]) => [el("dt", {}, k), el("dd", {}, x)])),
      ...replayCheck(res.body.summary.route),
      el("p", { class: "small" }, t.prPrivacy),
    );
  }

  async function cab(r) {
    say(t.loading);
    const res = await post("/cab/check", { sticker: r.sticker, keys: readKeys(localStorage), family: readFamilyKeys(localStorage) });
    if (res.status !== 200) return say(failText(res), "warn");
    const v = res.body;
    document.title = t.cabTitle;
    const paint = (verdict, m) => {
      const fam = cabFamilyView(t, v);
      const own = cabView(t, v, verdict, m);
      // A family link wins over "registered"; a passenger link keeps its own verdict.
      const view = fam && (v.state === "registered" || fam.alarm) ? fam : own;
      const parts = [card(view)];
      if (view !== own && v.state !== "registered") parts.push(card(own));
      else if (fam && view !== fam) parts.push(card(fam));
      if (v.state !== "unknown") parts.push(el("p", { class: "now" }, cabNowText(t, v)));
      if (verdict === "green" && v.licenceSeen) parts.push(el("p", { class: "small" }, t.cabLicence({ day: v.licenceSeen })));
      const links = el("div", { class: "links" });
      if (v.office) links.append(el("a", { href: `tel:${String(v.office).replace(/[^0-9+]/g, "")}`, class: "btn" }, t.cabCallOffice));
      if (view.alarm && navigator.share) links.append(el("button", { type: "button", onclick: () => navigator.share({ text: t.cabTellText({ plate: plateText(v.plate), time: clock(Date.now()) }) }).catch(() => {}) }, t.cabTellFamily));
      if (links.childElementCount) parts.push(links);
      if (v.state === "check_distance" && verdict === "amber" && navigator.geolocation) parts.push(el("button", { type: "button", onclick: locate }, t.cabAllow), el("p", { class: "small" }, t.cabLocNote));
      out.replaceChildren(...parts);
    };
    const locate = () => navigator.geolocation.getCurrentPosition(
      (pos) => { const m = metres(pos.coords.latitude, pos.coords.longitude, v.point.lat, v.point.lng); paint(cabVerdict(v.state, m, true, v.near || NEAR_METRES), m); },
      () => paint("amber", 0), { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
    if (v.state === "check_distance" && v.point) { paint("amber", 0); if (navigator.permissions) { navigator.permissions.query({ name: "geolocation" }).then((p) => { if (p.state === "granted") locate(); }).catch(() => {}); } }
    else paint(cabVerdict(v.state, 0, false), 0);
  }

  async function checkin(r, pax) {
    say(t.loading);
    const body = { tour: r.tour, code: r.code };
    if (pax) body.pax = pax.id;
    const res = await post("/tour/checkin", body);
    if (res.status === 410) return say(t.kOver, "warn");
    if (res.status === 401) return say(t.kBad, "warn");
    if (res.status === 404) return say(t.kNotOnList, "warn");
    if (res.status !== 200) return say(failText(res), "warn");
    const v = res.body;
    document.title = t.kTitle;
    const parts = [];
    // API 1.6.46: the shared code only asks; the guide or driver confirms.
    const waiting = pax && (v.pax || []).some((p) => p.id === pax.id && !p.back);
    if (waiting) parts.push(card({ tone: "quiet", title: t.kTitle, body: t.kAsked({ name: pax.name }) }));
    else if (pax) parts.push(card({ tone: "good", title: t.kTitle, body: t.kDone({ name: pax.name }) }));
    else parts.push(card({ tone: "quiet", title: t.kTitle, body: t.kPick }));
    if (v.halt && v.halt.place) parts.push(el("p", { class: "small" }, t.kAt({ place: v.halt.place })));
    parts.push(el("p", { class: "small" }, t.kCount({ back: v.back || 0, total: v.total || 0 })));
    if (!pax) parts.push(el("div", { class: "names" }, ...(v.pax || []).map((p) => el("button", { type: "button", class: p.back ? "name done" : "name", "aria-pressed": p.back ? "true" : "false", onclick: () => checkin(r, p) }, p.back ? `✓ ${p.name}` : p.name))));
    out.replaceChildren(...parts);
  }

  async function quote(r) {
    say(t.loading);
    const res = await post("/quote/read", { key: r.key });
    if (res.status !== 200) return say(failText(res), "warn");
    const v = res.body;
    document.title = `${t.qTitle} ${v.number || ""}`;
    const parts = [el("section", { class: "card quiet" }, el("h2", {}, `${v.agency || ""} · ${t.qTitle} ${v.number || ""}`), el("p", {}, t.qFor({ name: v.customer || "" })), el("p", {}, t.qFrom({ from: v.from || "", to: v.to || "" })), el("p", {}, t.qDays({ days: v.days || 1, pax: v.pax || 0 })), el("p", { class: "small" }, t.qVersion({ v: v.version || 1 })))];
    if ((v.lines || []).length) parts.push(el("ul", {}, ...v.lines.map((l) => el("li", {}, `${t.lineKinds[l.kind] || l.kind}: ${rupeesPlain(l.amount)}`))));
    if (v.total != null) parts.push(el("p", { class: "big" }, `${t.qTotal}: ${rupeesPlain(v.total)}`));
    if (v.gstRate) parts.push(el("p", { class: "small" }, t.qGst({ rate: v.gstRate, tax: rupeesPlain(v.tax) })));
    if (v.state === "expired") parts.push(card({ tone: "warn", title: t.qTitle, body: t.qExpired }));
    else if (v.state === "booked") parts.push(card({ tone: "good", title: t.qTitle, body: t.qBooked }));
    else if (v.state === "closed") parts.push(card({ tone: "quiet", title: t.qTitle, body: t.qClosed }));
    else if (v.validUntil) parts.push(el("p", { class: "small" }, t.qValid({ day: dayOf(v.validUntil) })));
    if (v.terms) parts.push(el("h3", {}, t.qTerms), el("p", { class: "small pre" }, v.terms));
    if (v.phone && v.state === "open") parts.push(el("div", { class: "links" }, el("a", { class: "btn", href: `tel:${String(v.phone).replace(/[^0-9+]/g, "")}` }, t.qCall)));
    out.replaceChildren(...parts);
  }

  function deviceId() {
    try {
      let d = localStorage.getItem("hushmile-rate-device");
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(d || "")) {
        const b = crypto.getRandomValues(new Uint8Array(18));
        d = btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        localStorage.setItem("hushmile-rate-device", d);
      }
      return d;
    } catch { return "web-" + Math.random().toString(36).slice(2).padEnd(16, "0"); }
  }

  async function rate(r) {
    say(t.loading);
    const device = deviceId();
    const res = await post("/rate/read", { key: r.key, device });
    if (res.status !== 200) return say(failText(res), "warn");
    const v = res.body;
    document.title = t.rTitle;
    if (v.state === "not_yet") return say(t.rNotYet, "quiet");
    if (v.state === "closed" && !v.mine) return say(t.rClosed, "quiet");
    const mine = v.mine || {};
    const pick = { driver: mine.driverStars || 0, trip: mine.tripStars || 0, reasons: new Set(mine.reasons || []) };
    const stars = (key, label) => el("fieldset", { class: "stars" }, el("legend", {}, label), ...[1, 2, 3, 4, 5].map((n) => el("button", { type: "button", class: n <= pick[key] ? "star on" : "star", "aria-label": t.stars({ n }), "aria-pressed": n === pick[key] ? "true" : "false", onclick: () => { pick[key] = n; paint(); } }, n <= pick[key] ? "★" : "☆")));
    const comment = el("textarea", { maxlength: "300", rows: "3", "aria-label": t.rComment });
    comment.value = mine.comment || "";
    const note = el("p", { class: "small" });
    // App 1.1.5: after a 5-star rating of a trip that reached safely, the
    // agency's Google review link (lower ratings stay with the agency only).
    let review = null;
    const askReview = async () => {
      if (!fiveStars(v.mine)) { review = null; return; }
      review = reviewOffer(await post("/rate/review", { key: r.key, device }));
    };
    const reviewBox = () => review && el("section", { class: "card good", role: "status" },
      el("p", {}, t.rReviewAsk({ agency: review.agency })),
      el("div", { class: "links" }, el("a", { class: "btn", href: review.link, target: "_blank", rel: "noopener noreferrer" }, t.rReviewButton)));
    const paint = () => {
      const canEdit = v.state === "open" && (!v.mine || v.canEdit);
      const parts = [el("h2", {}, t.rTitle), stars("driver", t.rDriver({ name: v.driver || "" })), stars("trip", t.rTrip),
        el("fieldset", { class: "chips" }, el("legend", {}, t.rReasons), ...(v.reasons || []).map((k) => el("button", { type: "button", class: pick.reasons.has(k) ? "chip on" : "chip", "aria-pressed": pick.reasons.has(k) ? "true" : "false", onclick: () => { pick.reasons.has(k) ? pick.reasons.delete(k) : pick.reasons.add(k); paint(); } }, t.reasons[k] || k))),
        el("label", {}, t.rComment), comment, note];
      if (canEdit) parts.push(el("button", { type: "button", onclick: send }, t.rSend));
      else if (v.mine) note.textContent = t.rLocked;
      if (v.editUntil && canEdit && v.mine) parts.push(el("p", { class: "small" }, t.rEdit({ time: clock(v.editUntil) })));
      const box = reviewBox();
      if (box) parts.push(box);
      out.replaceChildren(...parts);
    };
    const send = async () => {
      if (!pick.driver || !pick.trip) { note.textContent = t.rNeedStars; return; }
      const res2 = await post("/rate", { key: r.key, device, driverStars: pick.driver, tripStars: pick.trip, reasons: [...pick.reasons], comment: comment.value.trim().slice(0, 300) });
      if (res2.status === 200) { v.mine = { driverStars: pick.driver, tripStars: pick.trip }; v.canEdit = true; v.editUntil = res2.body.editUntil; await askReview(); paint(); note.textContent = t.rSaved; return; }
      note.textContent = res2.body.error === "rating_locked" ? t.rLocked : res2.body.error === "rating_closed" ? t.rClosed : failText(res2);
    };
    await askReview();
    paint();
  }

  function run() {
    $("title").textContent = t.title;
    $("back").textContent = t.back;
    // A windshield QR whose code is not ours (v.js sends #badcab): the
    // passenger stands next to a cab, so say plainly not to get in.
    if (location.hash === "#badcab") return out.replaceChildren(card({ tone: "bad", title: t.cabUnknown, body: t.cabUnknownBody, alarm: true }));
    const r = route(location.hash);
    if (!r) return say(t.badLink, "warn");
    if (r.kind === "invoice") return invoice(r);
    if (r.kind === "cab") return cab(r);
    if (r.kind === "checkin") return checkin(r);
    if (r.kind === "quote") return quote(r);
    if (r.kind === "slip") return slip(r);
    if (r.kind === "proof") return proof(r);
    return rate(r);
  }
  langPicker();
  run();
  addEventListener("hashchange", run);
}
