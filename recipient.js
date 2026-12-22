import { withDeadline } from "./net1214.js";
import { PRIMARY_RELAY, pickLanguage, setLanguage, dayAndClock, staleMarker } from "./hushmile-viewer.js";
import { LANGUAGE_INFO, STRINGS } from "./i18n.js";

const labels = {
 en: ["Refresh","Scheduled","On the road","Journey ended","Driver recorded pickup","I'm on board","Passenger link confirmed pickup","Latest location","Old location","Location pending","Access ends","Unable to check access","The travel office can see when this link is checked, including automatic updates."],
 hi: ["रीफ़्रेश","तय यात्रा","रास्ते में","यात्रा समाप्त","ड्राइवर ने पिकअप दर्ज किया","मैं सवार हूँ","यात्री लिंक से पिकअप की पुष्टि","ताज़ा जगह","पुरानी जगह","जगह का इंतज़ार","लिंक की अवधि","ऐक्सेस जाँच नहीं हुई","ऑफ़िस को लिंक की जाँच का समय दिखता है, अपने आप हुए अपडेट भी।"],
 te: ["రిఫ్రెష్","ప్రణాళికలో ఉంది","దారిలో","ప్రయాణం ముగిసింది","డ్రైవర్ పికప్ నమోదు చేశారు","నేను ఎక్కాను","ప్రయాణికుడి లింకుతో పికప్ నిర్ధారణ","తాజా స్థానం","పాత స్థానం","స్థానం కోసం వేచి ఉంది","లింక్ గడువు","ప్రవేశాన్ని తనిఖీ చేయలేకపోయాం","ఆటో అప్‌డేట్‌లతో సహా లింక్ తనిఖీ సమయం కార్యాలయానికి కనిపిస్తుంది."],
 ta: ["புதுப்பி","திட்டமிடப்பட்டது","வழியில்","பயணம் முடிந்தது","ஏறியதை ஓட்டுநர் பதிவு செய்தார்","நான் ஏறிவிட்டேன்","பயணி இணைப்பில் ஏறியது உறுதியானது","சமீபத்திய இடம்","பழைய இடம்","இடம் கிடைக்கவில்லை","காலாவதி","அணுகலைச் சரிபார்க்க முடியவில்லை","தானாகப் புதுப்பிக்கும் நேரம் உட்பட இணைப்பு சரிபார்க்கப்பட்ட நேரத்தை அலுவலகம் பார்க்கலாம்."],
 kn: ["ನವೀಕರಿಸಿ","ನಿಗದಿಯಾಗಿದೆ","ದಾರಿಯಲ್ಲಿ","ಪ್ರಯಾಣ ಮುಗಿದಿದೆ","ಚಾಲಕ ಪಿಕಪ್ ದಾಖಲಿಸಿದ್ದಾರೆ","ನಾನು ಹತ್ತಿದ್ದೇನೆ","ಪ್ರಯಾಣಿಕರ ಲಿಂಕ್‌ನಿಂದ ಪಿಕಪ್ ದೃಢವಾಗಿದೆ","ಇತ್ತೀಚಿನ ಸ್ಥಳ","ಹಳೆಯ ಸ್ಥಳ","ಸ್ಥಳಕ್ಕಾಗಿ ನಿರೀಕ್ಷೆ","ಅವಧಿ ಮುಕ್ತಾಯ","ಪ್ರವೇಶ ಪರಿಶೀಲಿಸಲಾಗಲಿಲ್ಲ","ಸ್ವಯಂ ನವೀಕರಣ ಸೇರಿ ಲಿಂಕ್ ಪರಿಶೀಲಿಸಿದ ಸಮಯ ಕಚೇರಿಗೆ ಕಾಣುತ್ತದೆ."],
};
const el = id => document.getElementById(id);
const set = (id, value) => { el(id).textContent = value; };
let version = 0, poll, expiry, map, marker, controller;
const select = el("language");
for (const [code, item] of Object.entries(LANGUAGE_INFO)) select.add(new Option(item.label,code));
select.value = pickLanguage("",navigator.languages);

function clearView() {
  clearTimeout(expiry);
  for (const id of ["plate","start","pickup","boarded","age","until","status"]) set(id,"");
  el("confirm").hidden = el("map").hidden = true;
  map?.remove();
  map = marker = null;
}

function render(d, t, words) {
  const time = ms => dayAndClock(ms,d.now);
  set("plate",d.vehicle);
  const states = {assigned:words[1],on_trip:words[2],arrived:t.webTlArrived(),ended:words[3]};
  set("status", states[d.status] ?? words[3]);
  if (d.startState === "not_confirmed" && d.status === "assigned") {
    set("status",t.opsLateStart({n:Math.max(0,Math.floor((d.now-d.scheduledAt)/60000))}));
  }
  set("start",d.startState === "driver_pin" ? t.foPinStarted({time:time(d.confirmedAt)}) : "");
  set("pickup",d.picked ? words[4]+" · "+time(d.picked) : "");
  set("boarded",d.confirmed ? words[6]+" · "+time(d.confirmed) : "");
  el("confirm").hidden = d.canConfirm !== true;
  set("until",words[10]+" · "+time(d.expiresAt));
  const loc = d.location;
  if (d.status !== "on_trip" || !loc) {
    map?.remove();
    map = marker = null;
    el("map").hidden = true;
    set("age",d.status === "on_trip" ? words[9] : "");
    return;
  }
  const old = staleMarker({last:loc},d.now);
  el("age").classList.toggle("old",old);
  set("age",(old?words[8]:words[7])+" · "+time(loc.at));
  if (!window.L) return;
  const pos = [loc.lat,loc.lng];
  el("map").hidden = false;
  if (!map) {
    map = L.map(el("map")).setView(pos,14);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
      attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    marker = L.circleMarker(pos,{radius:10,color:"white",weight:3,fillOpacity:1}).addTo(map);
  }
  marker.setLatLng(pos).setStyle({fillColor:old?"#875114":"#0860bb"});
  if (!map.getBounds().contains(pos)) map.panTo(pos);
}

async function refresh(confirm=false) {
  const current = ++version;
  clearTimeout(poll);
  controller?.abort();
  const lang = setLanguage(select.value), words = labels[lang], t = STRINGS[lang];
  document.documentElement.lang = lang;
  set("notice",words[12]);
  set("privacy",t.privacy());
  set("refresh",words[0]);
  set("confirm",words[5]);
  el("refresh").hidden = false;
  el("refresh").disabled = el("confirm").disabled = true;
  const key = location.hash.slice(1);
  const req = controller = new AbortController();
  const timer = setTimeout(()=>req.abort(),10000);
  let retry = true;
  try {
    if (!/^[a-f0-9]{32}$/.test(key)) { retry=false; throw Error(); }
    const res = await fetch(PRIMARY_RELAY+"/v1/family/viewer",withDeadline({
      method:"POST", credentials:"omit", cache:"no-store", redirect:"error", signal:req.signal,
      headers:{"Content-Type":"application/json"}, body:JSON.stringify({key,confirm}),
    }));
    const d = res.status === 404 ? {state:"off"} : res.ok ? await res.json() : null;
    if (current !== version) return;
    if (d?.state === "off" || d?.state === "expired") {
      clearView();
      retry=false;
      set("status",d.state==="off"?t.foPassOff():t.foPassEnded());
    } else {
      if (d?.state !== "active" || !Number.isSafeInteger(d.expiresAt) ||
          !Number.isSafeInteger(d.now) || d.now>=d.expiresAt) throw Error();
      clearTimeout(expiry);
      expiry=setTimeout(()=>{suspend();set("status",t.foPassEnded());el("refresh").disabled=false;},
        Math.min(2147483647,d.expiresAt-d.now));
      render(d,t,words);
    }
  } catch {
    if (current===version) {clearView();set("status",words[11]);}
  } finally {
    clearTimeout(timer);
    if (current===version) {
      el("refresh").disabled = el("confirm").disabled = false;
      if (retry) poll=setTimeout(()=>refresh(),30000);
    }
  }
}

function suspend() {
  version++;
  clearTimeout(poll);
  controller?.abort();
  clearView();
}
function resume() {
  suspend();
  if (!document.hidden) {set("status","…"); refresh();}
}
el("refresh").onclick=()=>refresh();
el("confirm").onclick=()=>refresh(true);
select.onchange=resume;
window.addEventListener("hashchange",resume);
window.addEventListener("pagehide",suspend);
window.addEventListener("pageshow",e=>{if(e.persisted) resume();});
document.addEventListener("visibilitychange",resume);
resume();
