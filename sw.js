// Hushmile watch page service worker (API 1.6.9): shows the browser alerts a
// family turned on. The server sends only the event kind, its time and the
// page language; the words are here, in the app's five languages. No caching
// of pages, no tracking. Clicking an alert opens the watch link it came from.
"use strict";

const PUSH_WORDS = {
  en: { title: "Hushmile", open: "Tap to open the trip page.", started: "The trip has started.", delay: "The trip is running late.", driver_changed: "The driver or vehicle has changed.", stop: "The vehicle reached a stop.", boarded: "A passenger was picked up.", arrived: "The trip reached the destination.", ended: "The trip has ended.", cancelled: "The trip was cancelled.", sos: "SOS was pressed. Open the trip page now.", sos_resolved: "The SOS was closed.", checkin_missed: "No check-in after the drop. Please call.", vehicle_changed: "The vehicle has changed. Same driver, same link.", silence: "No update from the trip for a while. The travel office has been told.", resumed: "Updates from the trip are coming in again.", link_off: "This trip link was turned off." },
  hi: { title: "Hushmile", open: "ट्रिप पेज खोलने के लिए टैप करें।", started: "ट्रिप शुरू हो गई है।", delay: "ट्रिप में देर हो रही है।", driver_changed: "ड्राइवर या वाहन बदल गया है।", stop: "वाहन एक पड़ाव पर पहुँचा।", boarded: "एक यात्री को लिया गया।", arrived: "ट्रिप मंज़िल पर पहुँच गई।", ended: "ट्रिप खत्म हो गई है।", cancelled: "ट्रिप रद्द कर दी गई।", sos: "SOS दबाया गया। अभी ट्रिप पेज खोलें।", sos_resolved: "SOS बंद हो गया।", checkin_missed: "उतरने के बाद चेक-इन नहीं हुई। कृपया कॉल करें।", vehicle_changed: "गाड़ी बदल गई है। वही ड्राइवर, वही लिंक।", silence: "कुछ समय से यात्रा का कोई अपडेट नहीं। ट्रैवल ऑफ़िस को बता दिया गया है।", resumed: "यात्रा के अपडेट फिर से आ रहे हैं।", link_off: "यह ट्रिप लिंक बंद कर दिया गया।" },
  te: { title: "Hushmile", open: "ట్రిప్ పేజీ తెరవడానికి నొక్కండి.", started: "ట్రిప్ మొదలైంది.", delay: "ట్రిప్ ఆలస్యంగా నడుస్తోంది.", driver_changed: "డ్రైవర్ లేదా వాహనం మారింది.", stop: "వాహనం ఒక ఆగే చోటుకు చేరింది.", boarded: "ఒక ప్రయాణికుడిని ఎక్కించుకున్నారు.", arrived: "ట్రిప్ గమ్యం చేరింది.", ended: "ట్రిప్ ముగిసింది.", cancelled: "ట్రిప్ రద్దయింది.", sos: "SOS నొక్కారు. ఇప్పుడే ట్రిప్ పేజీ తెరవండి.", sos_resolved: "SOS ముగిసింది.", checkin_missed: "దిగిన తర్వాత చెక్-ఇన్ లేదు. దయచేసి కాల్ చేయండి.", vehicle_changed: "వాహనం మారింది. అదే డ్రైవర్, అదే లింక్.", silence: "కొంతసేపటి నుంచి ప్రయాణం అప్‌డేట్ లేదు. ట్రావెల్ ఆఫీస్‌కు తెలియజేశాం.", resumed: "ప్రయాణం అప్‌డేట్‌లు మళ్లీ వస్తున్నాయి.", link_off: "ఈ ట్రిప్ లింక్ ఆపేశారు." },
  ta: { title: "Hushmile", open: "பயணப் பக்கத்தைத் திறக்கத் தட்டவும்.", started: "பயணம் தொடங்கியது.", delay: "பயணம் தாமதமாகிறது.", driver_changed: "ஓட்டுநர் அல்லது வாகனம் மாறியது.", stop: "வாகனம் ஒரு நிறுத்தத்தை அடைந்தது.", boarded: "ஒரு பயணி ஏற்றப்பட்டார்.", arrived: "பயணம் சேருமிடத்தை அடைந்தது.", ended: "பயணம் முடிந்தது.", cancelled: "பயணம் ரத்து செய்யப்பட்டது.", sos: "SOS அழுத்தப்பட்டது. உடனே பயணப் பக்கத்தைத் திறக்கவும்.", sos_resolved: "SOS முடிக்கப்பட்டது.", checkin_missed: "இறங்கிய பிறகு செக்-இன் இல்லை. அழைக்கவும்.", vehicle_changed: "வாகனம் மாறியது. அதே ஓட்டுநர், அதே இணைப்பு.", silence: "சிறிது நேரமாகப் பயணத் தகவல் இல்லை. பயண அலுவலகத்திற்குத் தெரிவிக்கப்பட்டது.", resumed: "பயணத் தகவல்கள் மீண்டும் வருகின்றன.", link_off: "இந்தப் பயண இணைப்பு நிறுத்தப்பட்டது." },
  kn: { title: "Hushmile", open: "ಟ್ರಿಪ್ ಪುಟ ತೆರೆಯಲು ಟ್ಯಾಪ್ ಮಾಡಿ.", started: "ಟ್ರಿಪ್ ಆರಂಭವಾಗಿದೆ.", delay: "ಟ್ರಿಪ್ ತಡವಾಗುತ್ತಿದೆ.", driver_changed: "ಚಾಲಕ ಅಥವಾ ವಾಹನ ಬದಲಾಗಿದೆ.", stop: "ವಾಹನ ಒಂದು ನಿಲ್ದಾಣ ತಲುಪಿದೆ.", boarded: "ಒಬ್ಬ ಪ್ರಯಾಣಿಕರನ್ನು ಹತ್ತಿಸಿಕೊಳ್ಳಲಾಗಿದೆ.", arrived: "ಟ್ರಿಪ್ ಗಮ್ಯ ತಲುಪಿದೆ.", ended: "ಟ್ರಿಪ್ ಮುಗಿದಿದೆ.", cancelled: "ಟ್ರಿಪ್ ರದ್ದಾಗಿದೆ.", sos: "SOS ಒತ್ತಲಾಗಿದೆ. ಈಗಲೇ ಟ್ರಿಪ್ ಪುಟ ತೆರೆಯಿರಿ.", sos_resolved: "SOS ಮುಗಿದಿದೆ.", checkin_missed: "ಇಳಿದ ನಂತರ ಚೆಕ್-ಇನ್ ಆಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಕರೆ ಮಾಡಿ.", vehicle_changed: "ವಾಹನ ಬದಲಾಗಿದೆ. ಅದೇ ಚಾಲಕ, ಅದೇ ಲಿಂಕ್.", silence: "ಸ್ವಲ್ಪ ಸಮಯದಿಂದ ಪ್ರಯಾಣದ ಅಪ್‌ಡೇಟ್ ಇಲ್ಲ. ಟ್ರಾವೆಲ್ ಆಫೀಸ್‌ಗೆ ತಿಳಿಸಲಾಗಿದೆ.", resumed: "ಪ್ರಯಾಣದ ಅಪ್‌ಡೇಟ್‌ಗಳು ಮತ್ತೆ ಬರುತ್ತಿವೆ.", link_off: "ಈ ಟ್ರಿಪ್ ಲಿಂಕ್ ಆಫ್ ಮಾಡಲಾಗಿದೆ." },
};
const LINK_CACHE = "hushmile-alert-link";
const LINK_KEY = "/__hm-alert-link";

/** Title and options for one push payload; null for a kind it does not know. */
function pushNote(data) {
  const d = data && typeof data === "object" ? data : {};
  const words = PUSH_WORDS[d.lang] || PUSH_WORDS.en;
  const body = words[d.kind];
  if (typeof body !== "string" || d.kind === "title" || d.kind === "open") return null;
  const urgent = d.kind === "sos" || d.kind === "checkin_missed";
  return {
    title: words.title,
    options: { body: `${body} ${words.open}`, tag: typeof d.tag === "string" ? d.tag.slice(0, 40) : "hushmile", renotify: urgent, requireInteraction: urgent, timestamp: typeof d.at === "number" ? d.at : Date.now(), data: { kind: d.kind } },
  };
}

if (typeof self !== "undefined" && self.addEventListener) {
  self.addEventListener("install", () => self.skipWaiting());
  self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
  self.addEventListener("push", (event) => {
    let data = null;
    try { data = event.data ? event.data.json() : null; } catch { data = null; }
    const note = pushNote(data);
    if (!note) return;
    event.waitUntil(self.registration.showNotification(note.title, note.options));
  });
  self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    event.waitUntil((async () => {
      let url = self.registration.scope;
      try {
        const got = await (await caches.open(LINK_CACHE)).match(LINK_KEY);
        const saved = got ? await got.text() : "";
        if (saved.startsWith(self.registration.scope)) url = saved;
      } catch {}
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of open) {
        if (c.url.split("#")[0] === url.split("#")[0] && "focus" in c) {
          if (c.url !== url && "navigate" in c) await c.navigate(url).catch(() => null);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    })());
  });
}

if (typeof module !== "undefined") module.exports = { PUSH_WORDS, pushNote, LINK_CACHE, LINK_KEY };
