import data from "./partner-data.mjs";
import { mountPartner } from "./business.mjs";

async function matchOnline(question, topic, signal) {
  const result = await fetch("https://api.hushmile.com/v1/partner/match", {
    method:"POST", credentials:"omit", referrerPolicy:"no-referrer", redirect:"error", signal,
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({question, topic, consent:true})
  });
  if (!result.ok) throw Error("Offline");
  return (await result.json()).topic;
}

const language = document.getElementById("language");
const preferred = navigator.language.split("-")[0];
language.value = Object.hasOwn(data.words, preferred) ? preferred : "en";
let dispose;
function render() {
  dispose?.();
  document.documentElement.lang = language.value;
  document.getElementById("policy").textContent = data.words[language.value].privacy;
  dispose = mountPartner(document.getElementById("partner"), data, { language:language.value, matchOnline });
}
language.onchange = render;
window.addEventListener("pagehide", () => dispose?.());
window.addEventListener("pageshow", e => { if (e.persisted) render(); });
render();
