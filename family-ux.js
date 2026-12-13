// The family page's ending and its brand lines (13 Dec 2026):
// - "Reached safe" with the arrival time on the km stone, and a Share that
//   says only who reached where and when (no link, no Journey Code, no phone);
// - "Call the office" as a real button, only with the travel office's phone
//   (the driver's and the traveller's phones stay inside the SOS banner);
// - "Booked with {agency}" near the top, and the footer line with the app's
//   own store page.
import { clock, t } from "./hushmile-viewer.js";
import { w } from "./gaps114.js";

/** The app's own store page (app repo lib/platform/android_host.dart). */
export const PLAY_URL = "https://play.google.com/store/apps/details?id=app.hushmile.journey";

/** A name or place for the share text, with anything that looks like a link,
 * a Journey Code or a phone number taken out. */
export function scrub(value, max = 80) {
  if (typeof value !== "string") return "";
  return value
    .replace(/\b(?:https?:\/\/|www\.)\S*/gi, " ")
    .replace(/\S*#\S+/g, " ")
    .replace(/\b[A-Za-z0-9]{4}-[A-Za-z0-9]{4}\b/g, " ")
    .replace(/\b(?=[A-Za-z]*\d)[A-Za-z0-9]{8}\b/g, " ")
    .replace(/\+?\d[\d\s().-]{4,}\d/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** The words to share once the trip reached its destination. */
export function shareText(state) {
  const name = scrub(state && state.arrivedName) || t.webDriver();
  const to = scrub(state && state.arrivedTo) || t.webDestination();
  const at = state && typeof state.arrivedAt === "number" ? state.arrivedAt : null;
  return at != null ? w("shareReached", { name, to, time: clock(at) }) : w("shareReachedNoTime", { name, to });
}

/** The green "Reached safe" stone; null unless the trip arrived (an early end
 * or a stopped link stays neutral). */
export function reachedView(state) {
  if (!state || state.arrived !== true || state.waiting === true) return null;
  const at = typeof state.arrivedAt === "number" ? state.arrivedAt : null;
  const label = w("reachedSafe");
  const time = at != null ? clock(at) : "";
  return { label, time, aria: time ? `${label} · ${time}` : label, share: shareText(state) };
}

/** Share with the phone's share sheet, else copy. Returns "shared",
 * "copied", "cancelled" (the person closed the sheet) or "fail". */
export async function shareOut(text, nav = globalThis.navigator) {
  if (nav && typeof nav.share === "function") {
    try {
      await nav.share({ text });
      return "shared";
    } catch (e) {
      if (e && e.name === "AbortError") return "cancelled";
      // Not allowed here (no tap, old browser): copy instead.
    }
  }
  try {
    if (!nav || !nav.clipboard || typeof nav.clipboard.writeText !== "function") return "fail";
    await nav.clipboard.writeText(text);
    return "copied";
  } catch {
    return "fail";
  }
}

/** The line under the Share button after a tap. */
export const shareNote = (result) => (result === "copied" ? w("shareCopied") : result === "fail" ? w("shareFail") : "");

/** "Call the office": only the travel office's phone from the agency card. */
export function officeCall(state) {
  const call = state && state.agency && state.agency.call;
  if (!call || typeof call.href !== "string" || !/^tel:\+?\d{6,}$/.test(call.href)) return null;
  return { label: t.webAgCall(), href: call.href };
}

/** The travel office's name: from the trip, else from the family link. */
export function agencyName(state, pass) {
  const fromTrip = state && state.agency && typeof state.agency.name === "string" ? state.agency.name.trim() : "";
  const fromPass = pass && pass.bookAgain && typeof pass.bookAgain.agency === "string" ? pass.bookAgain.agency.trim() : "";
  return (fromTrip || fromPass).slice(0, 80);
}

/** "Booked with {agency}" for the top of the page; "" without an agency. */
export const bookedWith = (agency) => (agency ? t.webAgBooked({ agency }) : "");

/** The footer: who sent the page, and the app's store page. */
export function footerParts(agency) {
  return { lead: agency ? w("footSentBy", { agency }) : w("footSent"), link: w("footOwn"), href: PLAY_URL };
}
