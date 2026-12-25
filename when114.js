// One date and clock style for the company pages, the cab page and the
// security desk. Same rules as lib/fmt114.dart and hushmile-viewer.js:
// "11 Jan 2027", "Jan 2027", 12-hour time, lowercase am/pm, and the
// Telugu, Tamil and Kannada day-period word before the time.
import { STRINGS } from "./i18n.js";

const NBSP = "\u00A0";
const IST_MS = 330 * 60 * 1000;
const PERIODS = {
  te: ["రాత్రి", "ఉదయం", "మధ్యాహ్నం", "సాయంత్రం"],
  ta: ["இரவு", "காலை", "மதியம்", "மாலை"],
  kn: ["ರಾತ್ರಿ", "ಬೆಳಿಗ್ಗೆ", "ಮಧ್ಯಾಹ್ನ", "ಸಂಜೆ"],
};

function months(lang) {
  const table = STRINGS[lang] || STRINGS.en;
  return table.monthsShort().split(" ");
}

function ist(ms) {
  const d = new Date(Number(ms) + IST_MS);
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    h: d.getUTCHours(),
    min: d.getUTCMinutes(),
  };
}

function period(hour, lang) {
  const words = PERIODS[lang];
  if (!words) return null;
  return hour < 4 || hour >= 19 ? words[0] : hour < 12 ? words[1] : hour < 16 ? words[2] : words[3];
}

/** "11 Jan 2027" from "2027-01-11". */
export function dayText(ymd, lang = "en") {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || "").trim());
  if (!m || +m[2] < 1 || +m[2] > 12) return String(ymd || "");
  return `${+m[3]}${NBSP}${months(lang)[+m[2] - 1]}${NBSP}${m[1]}`;
}

/** "Jan 2027" from "2027-01". */
export function monthText(ym, lang = "en") {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || "").trim());
  if (!m || +m[2] < 1 || +m[2] > 12) return String(ym || "");
  return `${months(lang)[+m[2] - 1]}${NBSP}${m[1]}`;
}

/** "10:20 am", or "ఉదయం 10:20" in Telugu, Tamil and Kannada. India time. */
export function clockText(ms, lang = "en") {
  if (!Number.isFinite(Number(ms)) || Number(ms) <= 0) return "";
  const p = ist(ms);
  const h = p.h % 12 === 0 ? 12 : p.h % 12;
  const word = period(p.h, lang);
  if (word) return `${word} ${h}:${String(p.min).padStart(2, "0")}`;
  return `${h}:${String(p.min).padStart(2, "0")} ${p.h >= 12 ? "pm" : "am"}`;
}

/** "11 Jan 2027" for a moment, in India time. */
export function dayOfMs(ms, lang = "en") {
  if (!Number.isFinite(Number(ms)) || Number(ms) <= 0) return "";
  const p = ist(ms);
  const ymd = `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
  return dayText(ymd, lang);
}

/** "11 Jan 2027, 10:20 am". */
export function whenText(ms, lang = "en") {
  const day = dayOfMs(ms, lang);
  const clock = clockText(ms, lang);
  if (!day || !clock) return "";
  return `${day}, ${clock.replace(" ", NBSP)}`;
}
