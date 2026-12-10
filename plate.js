// Hushmile 1.1.4 (review of the story screens, item 7): one way of writing a
// vehicle number, "TS09 AB 1234" (or "22 BH 1234 AA"), the same as the app's
// and the API's plateText. A vehicle that is not a plate ("45 seater") is
// shown as typed.
const INDIA = /^([A-Z]{2})(\d{1,2})([A-Z]{1,3})(\d{1,4})$/;
const BH = /^(\d{2})BH(\d{4})([A-Z]{1,2})$/;

export function plateText(v) {
  const t = String(v ?? "").trim().split(/\s+/).filter(Boolean).join(" ");
  const k = t.toUpperCase().replace(/[\s.\-]/g, "");
  let m = INDIA.exec(k);
  if (m) return `${m[1]}${m[2].padStart(2, "0")} ${m[3]} ${m[4]}`;
  m = BH.exec(k);
  if (m) return `${m[1]} BH ${m[2]} ${m[3]}`;
  return t;
}
