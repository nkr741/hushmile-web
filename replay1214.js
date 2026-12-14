// "Reached Safe" trip replay on the web (API 1.6.17, 14 Dec 2026).
//
// The family page (index.html) shows the replay the server draws from the
// trip's own GPS points, for 7 days after the arrival, when the pass says
// replay:true. The check page (check.html) checks a saved replay file against
// the route fingerprint sealed in a duty slip or a verified trip: it hashes
// the exact JSON the server put in the file's <metadata> and redraws the
// route from that JSON, so it never trusts the drawing in the file.
//
// No new data: everything comes from POST /v1/family/replay {key, lang}.
// The server SVG is shown only as an <img> (no script runs in an image) and
// only when it is a plain SVG of at most 20 KB.
import { PRIMARY_RELAY, language } from "./hushmile-viewer.js";
import { withDeadline } from "./net1214.js";

export const REPLAY_API = `${PRIMARY_RELAY}/v1/family/replay`;
export const REPLAY_MAX_BYTES = 20480;
const HEX32 = /^[0-9a-f]{32}$/i;

const WORDS = {
  en: {
    title: "How the trip went",
    intro: "See the route draw itself, with the stops, the times and the speed.",
    open: "See how the trip went",
    loading: "Loading the trip…",
    again: "Play again",
    km: "{km} km",
    avg: "Average speed {kmh} km/h",
    top: "Top speed {kmh} km/h",
    over: "Times over {limit} km/h: {n}",
    noOver: "No overspeed on this trip",
    gap: "No signal for {min} min (dashed line)",
    notOpen: "The trip replay shows after the arrival, for 7 days.",
    none: "This trip has no replay (no GPS points were kept).",
    off: "The travels turned this link off.",
    failed: "Could not load the trip. Check your internet and try again.",
    retry: "Try again",
    note: "Speeds are approximate, from the driver's phone GPS. Open for 7 days after the arrival.",
    alt: "Map of the trip from {from} to {to}",
  },
  te: {
    title: "ప్రయాణం ఎలా సాగింది",
    intro: "దారి తనంతట తానే గీసుకుంటూ, ఆగిన చోట్లు, సమయాలు, వేగంతో చూడండి.",
    open: "ప్రయాణం ఎలా సాగిందో చూడండి",
    loading: "ప్రయాణం లోడ్ అవుతోంది…",
    again: "మళ్లీ ప్లే చేయండి",
    km: "{km} కి.మీ",
    avg: "సగటు వేగం {kmh} కి.మీ/గం",
    top: "గరిష్ఠ వేగం {kmh} కి.మీ/గం",
    over: "{limit} కి.మీ/గం దాటిన సార్లు: {n}",
    noOver: "ఈ ప్రయాణంలో అతివేగం లేదు",
    gap: "{min} నిమిషాలు సిగ్నల్ లేదు (చుక్కల గీత)",
    notOpen: "ప్రయాణం రీప్లే చేరిన తర్వాత 7 రోజులు కనిపిస్తుంది.",
    none: "ఈ ప్రయాణానికి రీప్లే లేదు (GPS పాయింట్లు లేవు).",
    off: "ట్రావెల్స్ ఈ లింక్‌ని ఆపేసింది.",
    failed: "ప్రయాణం లోడ్ కాలేదు. ఇంటర్నెట్ చూసి మళ్లీ ప్రయత్నించండి.",
    retry: "మళ్లీ ప్రయత్నించండి",
    note: "వేగాలు డ్రైవర్ ఫోన్ GPS నుంచి సుమారుగా. చేరిన తర్వాత 7 రోజులు తెరుచుకుంటుంది.",
    alt: "{from} నుంచి {to} వరకు ప్రయాణం మ్యాప్",
  },
  hi: {
    title: "सफ़र कैसा रहा",
    intro: "रास्ता अपने आप बनता दिखेगा, रुकने की जगहें, समय और रफ़्तार के साथ।",
    open: "देखें सफ़र कैसा रहा",
    loading: "सफ़र लोड हो रहा है…",
    again: "फिर से चलाएँ",
    km: "{km} कि.मी.",
    avg: "औसत रफ़्तार {kmh} कि.मी./घं",
    top: "अधिकतम गति {kmh} कि.मी./घं",
    over: "{limit} कि.मी./घं से ऊपर कितनी बार: {n}",
    noOver: "इस सफ़र में तेज़ रफ़्तार नहीं",
    gap: "{min} मिनट सिग्नल नहीं (बिंदु वाली लाइन)",
    notOpen: "सफ़र का रीप्ले पहुँचने के बाद 7 दिन तक दिखता है।",
    none: "इस सफ़र का रीप्ले नहीं है (GPS पॉइंट नहीं रखे गए)।",
    off: "ट्रैवल्स ने यह लिंक बंद कर दिया है।",
    failed: "सफ़र लोड नहीं हुआ। इंटरनेट देखकर फिर कोशिश करें।",
    retry: "फिर कोशिश करें",
    note: "रफ़्तार ड्राइवर के फ़ोन GPS से, अनुमानित है। पहुँचने के बाद 7 दिन खुला रहता है।",
    alt: "{from} से {to} तक सफ़र का नक्शा",
  },
  ta: {
    title: "பயணம் எப்படி இருந்தது",
    intro: "வழி தானாக வரைவதைப் பாருங்கள், நின்ற இடங்கள், நேரங்கள், வேகத்துடன்.",
    open: "பயணம் எப்படி இருந்தது என்று பாருங்கள்",
    loading: "பயணம் ஏற்றப்படுகிறது…",
    again: "மீண்டும் இயக்கு",
    km: "{km} கி.மீ",
    avg: "சராசரி வேகம் {kmh} கி.மீ/ம",
    top: "அதிகபட்ச வேகம் {kmh} கி.மீ/ம",
    over: "{limit} கி.மீ/ம-ஐத் தாண்டிய முறைகள்: {n}",
    noOver: "இந்தப் பயணத்தில் அதிவேகம் இல்லை",
    gap: "{min} நிமிடம் சிக்னல் இல்லை (புள்ளிக் கோடு)",
    notOpen: "பயண ரீப்ளே சேர்ந்த பிறகு 7 நாள் தெரியும்.",
    none: "இந்தப் பயணத்துக்கு ரீப்ளே இல்லை (GPS புள்ளிகள் இல்லை).",
    off: "டிராவல்ஸ் இந்த லிங்கை நிறுத்திவிட்டது.",
    failed: "பயணத்தை ஏற்ற முடியவில்லை. இணையத்தைச் சரிபார்த்து மீண்டும் முயலுங்கள்.",
    retry: "மீண்டும் முயலுங்கள்",
    note: "வேகங்கள் ஓட்டுநர் போன் GPS-இலிருந்து, தோராயமானவை. சேர்ந்த பிறகு 7 நாள் திறந்திருக்கும்.",
    alt: "{from} முதல் {to} வரை பயண வரைபடம்",
  },
  kn: {
    title: "ಪ್ರಯಾಣ ಹೇಗಿತ್ತು",
    intro: "ದಾರಿ ತಾನೇ ಮೂಡುವುದನ್ನು ನೋಡಿ, ನಿಂತ ಸ್ಥಳಗಳು, ಸಮಯ ಮತ್ತು ವೇಗದ ಜೊತೆ.",
    open: "ಪ್ರಯಾಣ ಹೇಗಿತ್ತು ನೋಡಿ",
    loading: "ಪ್ರಯಾಣ ಲೋಡ್ ಆಗುತ್ತಿದೆ…",
    again: "ಮತ್ತೆ ಪ್ಲೇ ಮಾಡಿ",
    km: "{km} ಕಿ.ಮೀ",
    avg: "ಸರಾಸರಿ ವೇಗ {kmh} ಕಿ.ಮೀ/ಗಂ",
    top: "ಗರಿಷ್ಠ ವೇಗ {kmh} ಕಿ.ಮೀ/ಗಂ",
    over: "{limit} ಕಿ.ಮೀ/ಗಂ ಮೀರಿದ ಸಲ: {n}",
    noOver: "ಈ ಪ್ರಯಾಣದಲ್ಲಿ ಅತಿವೇಗ ಇಲ್ಲ",
    gap: "{min} ನಿಮಿಷ ಸಿಗ್ನಲ್ ಇಲ್ಲ (ಚುಕ್ಕೆ ಗೆರೆ)",
    notOpen: "ಪ್ರಯಾಣದ ರೀಪ್ಲೇ ತಲುಪಿದ ನಂತರ 7 ದಿನ ಕಾಣುತ್ತೆ.",
    none: "ಈ ಪ್ರಯಾಣಕ್ಕೆ ರೀಪ್ಲೇ ಇಲ್ಲ (GPS ಪಾಯಿಂಟ್‌ಗಳು ಇಲ್ಲ).",
    off: "ಟ್ರಾವೆಲ್ಸ್ ಈ ಲಿಂಕ್ ನಿಲ್ಲಿಸಿದೆ.",
    failed: "ಪ್ರಯಾಣ ಲೋಡ್ ಆಗಲಿಲ್ಲ. ಇಂಟರ್ನೆಟ್ ನೋಡಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    retry: "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
    note: "ವೇಗಗಳು ಚಾಲಕರ ಫೋನ್ GPS ನಿಂದ, ಅಂದಾಜು. ತಲುಪಿದ ನಂತರ 7 ದಿನ ತೆರೆದಿರುತ್ತೆ.",
    alt: "{from} ಇಂದ {to} ವರೆಗೆ ಪ್ರಯಾಣದ ನಕ್ಷೆ",
  },
};

export const REPLAY_WORDS = WORDS;

/** One replay string in the page's language, {name} filled from args. */
export function rw(key, args = {}, lang = language()) {
  const table = WORDS[lang] || WORDS.en;
  const raw = table[key] ?? WORDS.en[key] ?? "";
  return raw.replace(/\{(\w+)\}/g, (_, k) => (args[k] == null ? "" : String(args[k])));
}

const int = (v) => (Number.isInteger(v) ? v : null);

/**
 * POST /v1/family/replay {key, lang}. {replay, svg} on success, otherwise
 * {error}: off (410), not_open, none (no_replay or 404), failed (also a busy
 * server, 429: the family taps Try again).
 */
export async function readReplay(key, lang = language(), fetchFn = globalThis.fetch) {
  if (!HEX32.test(String(key || ""))) return { error: "none" };
  let res;
  try {
    res = await fetchFn(REPLAY_API, withDeadline({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, lang }), cache: "no-store", referrerPolicy: "no-referrer" }));
  } catch {
    return { error: "failed" };
  }
  let body = null;
  try { body = await res.json(); } catch {}
  if (res.ok && body && body.replay && typeof body.replay === "object") {
    return { replay: body.replay, svg: safeSvg(body.svg) };
  }
  const code = body && typeof body.error === "string" ? body.error : "";
  if (res.status === 410 || code === "off") return { error: "off" };
  if (code === "not_open") return { error: "not_open" };
  if (res.status === 404 || code === "no_replay" || code === "not_found") return { error: "none" };
  return { error: "failed" };
}

/** The server SVG when it is plain and small; null otherwise. */
export function safeSvg(svg) {
  if (typeof svg !== "string") return null;
  const s = svg.trim();
  if (!s.startsWith("<svg") || !s.endsWith("</svg>")) return null;
  if (new TextEncoder().encode(s).length > REPLAY_MAX_BYTES) return null;
  if (/<script|<foreignObject|\bon[a-z]+\s*=|javascript:|href\s*=\s*["']?(?!#)/i.test(s)) return null;
  return s;
}

/** A data: address for an <img>; no script runs in an image. */
export function svgDataUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** The lines under the picture: distance, speeds, overspeed, gaps. */
export function replayLines(rp, lang = language()) {
  const c = (rp && rp.core) || {};
  const out = [];
  if (typeof c.km === "number" && c.km > 0) out.push(rw("km", { km: c.km.toFixed(1) }, lang));
  if (rp && rp.speed) {
    if (int(c.avgKmh) > 0) out.push(rw("avg", { kmh: c.avgKmh }, lang));
    if (int(c.maxKmh) > 0) out.push(rw("top", { kmh: c.maxKmh }, lang));
    const over = Array.isArray(c.over) ? c.over.length : 0;
    if (int(c.limit) > 0) out.push(over ? rw("over", { limit: c.limit, n: over }, lang) : rw("noOver", {}, lang));
  }
  for (const g of Array.isArray(c.gaps) ? c.gaps : []) if (int(g.min) > 0) out.push(rw("gap", { min: g.min }, lang));
  return out;
}

/**
 * The replay button: hidden while loading, after an answer that will not
 * change (off, none, not open) and when the trip came back without a picture
 * (nothing to play again); "Play again" with a picture, "Try again" after a
 * failure, else "See how the trip went".
 */
export function replayButton(got, busy, lang = language()) {
  const shown = !!(got && got.replay);
  const hidden = !!busy || !!(got && (got.error === "off" || got.error === "none" || got.error === "not_open")) || (shown && !got.svg);
  const label = shown ? rw("again", {}, lang) : got && got.error ? rw("retry", {}, lang) : rw("open", {}, lang);
  return { hidden, label };
}

/** The family's error line. */
export function replayError(code, lang = language()) {
  return rw({ off: "off", not_open: "notOpen", none: "none" }[code] || "failed", {}, lang);
}

// ---- Check page: a saved replay file against a sealed fingerprint ------------

/** The exact text of <metadata id="hushmile-replay"> in a replay file, or null. */
export function replayFileCore(text) {
  if (typeof text !== "string" || text.length > 200_000) return null;
  const m = /<metadata id="hushmile-replay">([^<]*)<\/metadata>/.exec(text);
  if (!m) return null;
  try {
    const core = JSON.parse(m[1]);
    if (!core || typeof core !== "object" || typeof core.path !== "string") return null;
    return { raw: m[1], core };
  } catch {
    return null;
  }
}

/** sha256 of the metadata bytes, as lowercase hex. */
export async function sha256Hex(text, subtle = globalThis.crypto && globalThis.crypto.subtle) {
  if (!subtle) return null;
  const buf = await subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** matches | no_match | not_file, for a replay file and a sealed fingerprint. */
export async function checkReplayFile(text, fingerprint, subtle) {
  const got = replayFileCore(text);
  if (!got) return { state: "not_file" };
  const hash = await sha256Hex(got.raw, subtle);
  if (!hash) return { state: "not_file" };
  return { state: hash === String(fingerprint || "").toLowerCase() ? "matches" : "no_match", core: got.core };
}

/** Google encoded polyline (5 decimals) to [[lat, lng]]. */
export function decodePolyline(s) {
  const pts = [];
  let i = 0, lat = 0, lng = 0;
  const next = () => {
    let shift = 0, result = 0, b;
    do {
      if (i >= s.length) return null;
      b = s.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < s.length) {
    const a = next(), b = next();
    if (a == null || b == null) break;
    lat += a; lng += b;
    pts.push([lat / 1e5, lng / 1e5]);
  }
  return pts;
}

/**
 * A plain picture of the route from the checked JSON (not from the file's
 * drawing): segments as [x1, y1, x2, y2, dashed], start and end points.
 */
export function routeSketch(core, w = 600, h = 360, pad = 20) {
  const pts = decodePolyline(String(core.path || ""));
  if (pts.length < 2) return null;
  const lats = pts.map((p) => p[0]), lngs = pts.map((p) => p[1]);
  const s = Math.min(...lats), n = Math.max(...lats), west = Math.min(...lngs), e = Math.max(...lngs);
  const k = Math.cos(((s + n) / 2) * Math.PI / 180);
  const spanX = Math.max((e - west) * k, 1e-6), spanY = Math.max(n - s, 1e-6);
  const scale = Math.min((w - 2 * pad) / spanX, (h - 2 * pad) / spanY);
  const ox = (w - spanX * scale) / 2, oy = (h - spanY * scale) / 2;
  const xy = ([la, ln]) => [ox + (ln - west) * k * scale, h - (oy + (la - s) * scale)];
  const gapAt = new Set((Array.isArray(core.gaps) ? core.gaps : []).map((g) => g.i));
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = xy(pts[i]), [x2, y2] = xy(pts[i + 1]);
    segs.push([x1, y1, x2, y2, gapAt.has(i)]);
  }
  return { w, h, segs, start: xy(pts[0]), end: xy(pts[pts.length - 1]) };
}
