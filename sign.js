// Duty slip signing page (API 1.6.9): https://watch.hushmile.com/#s<key>.
// The customer checks the trip, types a name and signs with a finger on the
// canvas. Only the pen strokes (0..1000 box) and the name are sent: no
// camera, no photo, no sign-in. The key stays in the fragment and goes to the
// server only in a POST body.
import { LANGUAGES, pickLanguage, setLanguage, t, language, dayAndClock } from "./hushmile-viewer.js";
import { LANGUAGE_INFO } from "./i18n.js";
import { pageKey, packStrokes, readSlip, readyToSign, signSlip, slipRows, w } from "./gaps114.js";

const $ = (id) => document.getElementById(id);
const key = pageKey(location.hash, "s");
let slip = null;
let strokes = [];
let message = "";
let tone = "";

function saved() { try { return localStorage.getItem("hushmile-lang"); } catch { return null; } }

function say(key, kind = "bad") { message = key; tone = kind; paint(); }

function paint() {
  document.documentElement.lang = language();
  document.title = `Hushmile · ${w("slipTitle")}`;
  $("title").textContent = w("slipTitle");
  $("lang-label").textContent = t.language();
  $("privacy").textContent = t.privacy();
  $("msg").textContent = message ? w(message) : "";
  $("msg").className = `msg ${tone}`;
  const s = slip && slip.slip;
  $("slip").hidden = !s;
  if (s) {
    $("company").textContent = s.company || w("slipTitle");
    $("lead").textContent = w("slipLead");
    $("facts").replaceChildren(...slipRows(s).flatMap(([label, value]) => [Object.assign(document.createElement("dt"), { textContent: label }), Object.assign(document.createElement("dd"), { textContent: value })]));
  }
  const open = !!slip && slip.state === "open";
  $("signing").hidden = !open;
  $("name-label").textContent = w("slipName");
  $("pad-label").textContent = w("slipSignHere");
  $("clear").textContent = w("slipClear");
  $("sign").textContent = w("slipSign");
  $("no-photo").textContent = w("slipNoPhoto");
  const signed = !!slip && slip.state === "signed";
  $("done").hidden = !signed;
  if (signed) {
    $("signed").textContent = w("slipSigned", { name: slip.signer || "", at: slip.signedAt ? dayAndClock(slip.signedAt) : "" });
  }
}

function fillLanguages() {
  const select = $("lang");
  select.replaceChildren(...["system", ...LANGUAGES].map((code) => Object.assign(document.createElement("option"), { value: code, textContent: code === "system" ? t.languageSystem() : LANGUAGE_INFO[code].label })));
  select.value = saved() || "system";
}

// ---- The pad ----
const pad = $("pad");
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
  ctx.strokeStyle = "#14213d";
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

$("sign").addEventListener("click", async () => {
  const r = pad.getBoundingClientRect();
  const packed = packStrokes(strokes, r.width || 1, r.height || 1);
  const name = $("name").value;
  if (!readyToSign(name, packed)) return say("slipNeedMore");
  $("sign").disabled = true;
  const got = await signSlip(key, name, packed);
  $("sign").disabled = false;
  if (got.error === "signed") return load();
  if (got.error) return say({ expired: "slipExpired", not_found: "slipNotFound", need_more: "slipNeedMore" }[got.error] || "slipFail");
  slip = got;
  message = "";
  paint();
  drawSigned(packed);
});

/** The signature as it was saved (0..1000 box), on the done card. */
function drawSigned(packed) {
  const c = $("shown");
  const r = c.getBoundingClientRect();
  c.width = Math.round(r.width) || 300;
  c.height = Math.round(r.height) || 220;
  const ctx = c.getContext("2d");
  ctx.lineWidth = 2.5; ctx.lineCap = "round"; ctx.strokeStyle = "#14213d";
  for (const st of packed || []) {
    ctx.beginPath();
    for (let i = 0; i < st.length; i += 2) {
      const x = (st[i] / 1000) * c.width, y = (st[i + 1] / 1000) * c.height;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
}

async function load() {
  if (!key) return say("slipNotFound");
  const got = await readSlip(key);
  if (got.error) return say({ expired: "slipExpired", not_found: "slipNotFound" }[got.error] || "slipFail");
  slip = got;
  message = slip.state === "expired" ? "slipExpired" : "";
  tone = "bad";
  paint();
  if (slip.state === "open") fitPad();
}

$("lang").addEventListener("change", () => {
  const choice = $("lang").value;
  try { choice === "system" ? localStorage.removeItem("hushmile-lang") : localStorage.setItem("hushmile-lang", choice); } catch {}
  setLanguage(pickLanguage(choice === "system" ? null : choice, navigator.languages || [navigator.language]));
  fillLanguages();
  paint();
});
addEventListener("resize", () => { if (slip && slip.state === "open") fitPad(); });

setLanguage(pickLanguage(saved(), navigator.languages || [navigator.language]));
fillLanguages();
paint();
load();
