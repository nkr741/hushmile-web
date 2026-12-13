// App-first family links (app 1.1.5, 14 Dec 2026). On an Android phone a
// family journey opens in the Hushmile app: this page shows "Open in
// Hushmile app" (an intent link the app answers; without the app Android goes
// to Google Play) and "Get the free app". Installing from here hands the
// journey link to the app through Google Play's install referrer, so the
// journey opens by itself after the install.
//
// What stays in the browser: iPhones and computers (no app there yet), a
// journey with an SOS (the map and the help come first, no install step),
// the passenger's own drop-off code page (#d<key>) and every other page
// (duty slip, statements, company, cab, check, join, circle).
import { PLAY_URL } from "./family-ux.js";

export const APP_PACKAGE = "app.hushmile.journey";

/** True on an Android phone or tablet. */
export function isAndroid(ua) {
  return /Android/i.test(String(ua || ""));
}

/**
 * Show the install screen instead of the map? Only on Android, only for a
 * journey (not the drop-off code alone), and never while an SOS is on.
 */
export function appFirst({ ua, code, sos = false }) {
  return isAndroid(ua) && !!code && !sos;
}

// The same check the app makes on what it receives (lib/app_first.dart).
const PAYLOAD = /^[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}(\.[A-Za-z0-9_-]{1,40}){0,4}$/;

/** The part after "#" the app takes; null when it is not one. */
export function appPayload(hash) {
  const h = String(hash || "").replace(/^#/, "").trim();
  return h.length <= 200 && PAYLOAD.test(h) ? h : null;
}

/** Google Play with the journey as the install referrer ("hm=<payload>"). */
export function playLink(hash) {
  const p = appPayload(hash);
  return p ? `${PLAY_URL}&referrer=${encodeURIComponent(`hm=${p}`)}` : PLAY_URL;
}

/** "Open in Hushmile app": the app opens the journey; without it, Google Play. */
export function openAppLink(hash) {
  const p = appPayload(hash);
  if (!p) return playLink("");
  return `intent://watch?l=${encodeURIComponent(p)}#Intent;scheme=hushmile;package=${APP_PACKAGE};S.browser_fallback_url=${encodeURIComponent(playLink(p))};end`;
}

export const APP_WORDS = {
  en: {
    title: "Open this journey in the Hushmile app",
    body: "Family journeys now open in the free Hushmile app. Install it once, and this journey opens by itself.",
    open: "Open in Hushmile app",
    install: "Get the free app on Google Play",
    note: "So that this journey opens by itself after the install, this page passes the journey link to Google Play.",
  },
  te: {
    title: "ఈ ప్రయాణాన్ని Hushmile యాప్‌లో తెరవండి",
    body: "కుటుంబ ప్రయాణాలు ఇప్పుడు ఉచిత Hushmile యాప్‌లో తెరుచుకుంటాయి. ఒక్కసారి ఇన్‌స్టాల్ చేస్తే, ఈ ప్రయాణం దానంతట అదే తెరుచుకుంటుంది.",
    open: "Hushmile యాప్‌లో తెరవండి",
    install: "Google Playలో ఉచిత యాప్ పొందండి",
    note: "ఇన్‌స్టాల్ తర్వాత ఈ ప్రయాణం దానంతట అదే తెరుచుకోవడానికి, ఈ పేజీ ప్రయాణ లింక్‌ను Google Playకి పంపుతుంది.",
  },
  hi: {
    title: "यह यात्रा Hushmile ऐप में खोलें",
    body: "परिवार की यात्राएँ अब मुफ़्त Hushmile ऐप में खुलती हैं। एक बार इंस्टॉल करें, यह यात्रा अपने-आप खुल जाएगी।",
    open: "Hushmile ऐप में खोलें",
    install: "Google Play से मुफ़्त ऐप लें",
    note: "इंस्टॉल के बाद यह यात्रा अपने-आप खुले, इसके लिए यह पेज यात्रा का लिंक Google Play को भेजता है।",
  },
  ta: {
    title: "இந்தப் பயணத்தை Hushmile செயலியில் திறக்கவும்",
    body: "குடும்பப் பயணங்கள் இப்போது இலவச Hushmile செயலியில் திறக்கும். ஒருமுறை நிறுவினால், இந்தப் பயணம் தானாகவே திறக்கும்.",
    open: "Hushmile செயலியில் திறக்கவும்",
    install: "Google Play-இல் இலவச செயலியைப் பெறவும்",
    note: "நிறுவிய பின் இந்தப் பயணம் தானாகத் திறக்க, இந்தப் பக்கம் பயண இணைப்பை Google Play-க்கு அனுப்புகிறது.",
  },
  kn: {
    title: "ಈ ಪ್ರಯಾಣವನ್ನು Hushmile ಆ್ಯಪ್‌ನಲ್ಲಿ ತೆರೆಯಿರಿ",
    body: "ಕುಟುಂಬದ ಪ್ರಯಾಣಗಳು ಈಗ ಉಚಿತ Hushmile ಆ್ಯಪ್‌ನಲ್ಲಿ ತೆರೆಯುತ್ತವೆ. ಒಮ್ಮೆ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಿದರೆ, ಈ ಪ್ರಯಾಣ ತಾನಾಗಿಯೇ ತೆರೆಯುತ್ತದೆ.",
    open: "Hushmile ಆ್ಯಪ್‌ನಲ್ಲಿ ತೆರೆಯಿರಿ",
    install: "Google Play ನಲ್ಲಿ ಉಚಿತ ಆ್ಯಪ್ ಪಡೆಯಿರಿ",
    note: "ಇನ್‌ಸ್ಟಾಲ್ ಆದ ನಂತರ ಈ ಪ್ರಯಾಣ ತಾನಾಗಿಯೇ ತೆರೆಯಲು, ಈ ಪುಟ ಪ್ರಯಾಣದ ಲಿಂಕ್ ಅನ್ನು Google Play ಗೆ ಕಳುಹಿಸುತ್ತದೆ.",
  },
};

/** The install screen's words in [lang] (English when unknown). */
export function appWords(lang) {
  return APP_WORDS[lang] || APP_WORDS.en;
}
