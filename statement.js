// Client statement page (API 1.6.9): https://watch.hushmile.com/#c<key>.
// No sign-in: the key in the link (sent only in a POST body) opens the
// statement the travel office shared, until it expires or is turned off.
import { LANGUAGES, pickLanguage, setLanguage, t, language } from "./hushmile-viewer.js";
import { LANGUAGE_INFO } from "./i18n.js";
import { dayText, pageKey, readStatement, rupees, statementPdf, w } from "./gaps114.js";

const $ = (id) => document.getElementById(id);
const key = pageKey(location.hash, "c");
let st = null;
let message = "";

function saved() { try { return localStorage.getItem("hushmile-lang"); } catch { return null; } }

function li(left, right, cls = "") {
  const el = document.createElement("li");
  el.append(Object.assign(document.createElement("span"), { textContent: left }), Object.assign(document.createElement("span"), { textContent: right, className: cls }));
  return el;
}

function paint() {
  document.documentElement.lang = language();
  document.title = `Hushmile · ${w("stTitle")}`;
  $("title").textContent = w("stTitle");
  $("lang-label").textContent = t.language();
  $("privacy").textContent = t.privacy();
  $("note").textContent = w("stNote");
  $("msg").textContent = message ? w(message) : "";
  $("head").hidden = !st;
  $("inv").hidden = !st || !(st.invoices || []).length;
  $("rows").hidden = !st || !(st.rows || []).length;
  if (!st) return;
  $("agency").textContent = st.agency || "";
  $("customer").textContent = [st.customer && st.customer.name, st.customer && st.customer.gstin].filter(Boolean).join(" · ");
  $("period").textContent = w("stPeriod", { from: dayText(st.from), to: dayText(st.to) });
  const sums = [[w("stOpening"), st.opening], [w("stBilled"), st.debits], [w("stPaid"), st.credits], [w("stBalance"), st.closing]];
  $("sums").replaceChildren(...sums.flatMap(([l, v]) => [Object.assign(document.createElement("dt"), { textContent: l }), Object.assign(document.createElement("dd"), { textContent: rupees(v), className: l === w("stBalance") ? "total" : "" })]));
  $("pdf").textContent = w("stPdf");
  $("inv-title").textContent = w("stInvoices");
  $("inv-list").replaceChildren(...(st.invoices || []).slice(0, 200).map((v) => {
    const right = [rupees(v.total), v.owed > 0 ? w("stOwed", { amount: rupees(v.owed) }) : "", v.dueDay ? (v.overdue && v.owed > 0 ? `${w("stOverdue")} · ${w("stDue", { day: dayText(v.dueDay) })}` : w("stDue", { day: dayText(v.dueDay) })) : ""].filter(Boolean).join(" · ");
    return li(`${v.number || ""} · ${dayText(v.day)}`, right, v.overdue && v.owed > 0 ? "late" : "");
  }));
  $("row-list").replaceChildren(...(st.rows || []).slice(0, 500).map((r) => li(`${dayText(r.day)} · ${r.text || ""}`, `${r.debit ? `+${rupees(r.debit)}` : ""}${r.credit ? `−${rupees(r.credit)}` : ""} · ${rupees(r.balance)}`)));
}

function fillLanguages() {
  const select = $("lang");
  select.replaceChildren(...["system", ...LANGUAGES].map((code) => Object.assign(document.createElement("option"), { value: code, textContent: code === "system" ? t.languageSystem() : LANGUAGE_INFO[code].label })));
  select.value = saved() || "system";
}

async function load() {
  if (!key) { message = "stNotFound"; return paint(); }
  const got = await readStatement(key);
  if (got.error) message = { off: "stOff", expired: "stExpired", not_found: "stNotFound" }[got.error] || "stFail";
  else { st = got; message = ""; }
  paint();
}

$("pdf").addEventListener("click", async () => {
  $("pdf").disabled = true;
  const blob = await statementPdf(key);
  $("pdf").disabled = false;
  if (!blob) { message = "stFail"; return paint(); }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `statement-${st && st.from ? st.from : "hushmile"}.pdf`;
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

setLanguage(pickLanguage(saved(), navigator.languages || [navigator.language]));
fillLanguages();
paint();
load();
