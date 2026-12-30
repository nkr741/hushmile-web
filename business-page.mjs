import data from "./partner-data.mjs";
import { mountPartner } from "./business.mjs";

async function post(route,body,signal) {
  const result = await fetch("https://api.hushmile.com/v1/partner/"+route, {
    method:"POST", credentials:"omit", referrerPolicy:"no-referrer", redirect:"error", signal,
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify(body)
  });
  if (!result.ok) throw Error("Offline");
  return result.json();
}
async function matchOnline(question, topic, signal) {
  return (await post("match",{question,topic,consent:true},signal)).topic;
}
const storageKey="hushmile-partner-v1";
const memory={
  save:data=>localStorage.setItem(storageKey,JSON.stringify(data)),
  clear:()=>localStorage.removeItem(storageKey),
  read(){
    try{
      const value=JSON.parse(localStorage.getItem(storageKey));
      if (Number.isFinite(value?.until) && value.until>Date.now())return value;
      if(value)this.clear();
    }catch{ /* storage is optional */ }
    return null;
  }
};
const language = document.getElementById("language");
const fragment = new URLSearchParams(location.hash.slice(1));
const key = fragment.get("reminder");
const managing = /^[a-f0-9]{48}$/.test(key||"");
if(managing)history.replaceState(null,"",location.pathname);
const preferred = (managing && fragment.get("lang")) || navigator.language.split("-")[0];
language.value = Object.hasOwn(data.words, preferred) ? preferred : "en";
let dispose;
function render() {
  dispose?.();
  document.documentElement.lang = language.value;
  const t=data.words[language.value];
  document.getElementById("policy").textContent = t.privacy;
  const root=document.getElementById("partner");
  // Opening a mail link (including automated link previews) never confirms it.
  if(managing){
    root.replaceChildren();
    const status=document.createElement("p");
    status.setAttribute("role","status");
    status.textContent=t.follow;
    root.append(status);
    for(const action of ["confirm","cancel"]){
      const button=document.createElement("button");
      button.type="button";
      button.textContent=t[action];
      button.onclick=async()=>{
        const controller=new AbortController();
        const timer=setTimeout(()=>controller.abort(),10000);
        language.disabled=true;
        for(const b of root.querySelectorAll("button"))b.disabled=true;
        try{
          await post("follow",{key,action},controller.signal);
          status.textContent=action==="confirm"?t.scheduled:t.cancelled;
          if(action==="cancel")root.replaceChildren(status);
          else button.remove();
        }catch{status.textContent=t.unavailable;}
        finally{
          clearTimeout(timer);
          language.disabled=false;
          for(const b of root.querySelectorAll("button"))b.disabled=false;
        }
      };
      root.append(button);
    }
    return;
  }
  dispose = mountPartner(root, data, {language:language.value,matchOnline,memory,
    quote:(body,signal)=>post("quote",body,signal),follow:(body,signal)=>post("follow",body,signal)});
}
language.onchange = render;
window.addEventListener("pagehide", () => dispose?.());
window.addEventListener("pageshow", e => { if (e.persisted) render(); });
render();
