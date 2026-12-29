// Shared between the website and Owner Admin. The public demo receives no
// credentials, account data or write callbacks.
export function matchTopic(terms, raw) {
  const text = raw.trim().toLowerCase();
  let best = "", score = 0;
  for (const [key, phrases] of Object.entries(terms)) {
    for (const phrase of phrases.split("|")) {
      const hit = /^[a-z -]+$/.test(phrase)
        ? new RegExp("(^|[^a-z])" + phrase + "s?([^a-z]|$)").test(text)
        : text.includes(phrase);
      const weight = phrase.length + (key === "fuel" ? 6 : 0) + (["driver", "fleet", "role"].includes(key) ? 0 : 10);
      if (hit && weight > score) { best = key; score = weight; }
    }
  }
  return best;
}

export function mountPartner(root, data, { language, routes, matchOnline } = {}) {
  const lang = Object.hasOwn(data.words, language) ? language : "en";
  const t = data.words[lang];
  const owner = Boolean(routes);
  let step = -1, topic = "", pending = "", listening = null, request, disposed = false;
  let speaking = false;
  function add(parent, tag, text, cls) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    el.textContent = text;
    parent.append(el);
    return el;
  }
  function button(parent, text, handler) {
    const el = add(parent, "button", text);
    el.type = "button";
    el.onclick = handler;
    return el;
  }
  function link(parent, text, href) {
    const el = add(parent, "a", text);
    el.href = href;
    el.rel = "noreferrer";
  }
  root.replaceChildren();
  root.lang = lang;
  const bar = add(root, "div", "", "bp-row");
  add(bar, "strong", t.title);
  button(bar, t.reset, reset);
  const log = add(root, "div", "", "bp-history");
  log.setAttribute("role", "log");
  const options = add(root, "div", "", "bp-row");
  const form = add(root, "form", "", "bp-row");
  const input = add(form, "input", "");
  input.placeholder = t.question;
  input.setAttribute("aria-label", t.question);
  input.maxLength = 500;
  input.autocomplete = "off";
  const submit = add(form, "button", t.send);
  submit.type = "submit";
  const controls = add(root, "div", "", "bp-row");
  const note = add(root, "small", "");
  note.setAttribute("role", "status");
  const topics = add(root, "div", "", "bp-row bp-topics");
  function speak(answer) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { note.textContent = t.voiceError; return; }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(answer);
    u.lang = lang + "-IN";
    u.onerror = () => { if (!disposed) note.textContent = t.voiceError; };
    window.speechSynthesis.speak(u);
  }
  function render(question, answer) {
    if (question) add(log, "p", question, "bp-user");
    add(log, "p", answer, "bp-answer");
    while (log.children.length > 32) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
    if (speaking) speak(answer);
    options.replaceChildren();
    if (step >= 0) {
      if (step > 0) button(options, t.back, () => demo(step - 1));
      if (step + 1 < data.demo.length) button(options, t.next, () => demo(step + 1));
      button(options, t.finish, reset);
    } else {
      button(options, t.demo, () => demo(0));
      if (!owner) link(options, t.setup, "hushmile://business");
      else for (const [key, path] of Object.entries(routes)) link(options, t[key], path);
    }
    if (pending) {
      link(options, t.support, "mailto:support@hushmile.com");
      if (matchOnline) button(options, t.cloud, online);
    }
  }
  function reset() {
    stop();
    step = -1; topic = pending = input.value = note.textContent = "";
    log.replaceChildren();
    render("", owner ? t.select : t.start);
  }
  function demo(index) {
    request?.abort(); pending = "";
    step = index;
    topic = data.demo[index];
    render(t.demo + " · " + (step + 1) + "/" + data.demo.length + " · " + t[topic], t[topic + "Text"]);
  }
  function stop() {
    request?.abort();
    speaking = false;
    listening?.abort();
    listening = null;
    window.speechSynthesis?.cancel();
  }
  function ask(raw, key = "", voice = false) {
    const q = raw.trim().slice(0, 500);
    if (!q || disposed) return;
    stop();
    speaking = voice;
    note.textContent = "";
    input.value = pending = "";
    if (q === t.reset) return reset();
    if (step >= 0 && q.toLowerCase() === t.next.toLowerCase() && step + 1 < data.demo.length) return demo(step + 1);
    const k = key || matchTopic(data.terms, q);
    if (k === "demo") return demo(0);
    if (k === "setup" && step >= 0) return render(q, t.guide);
    if (k === "setup") { step = -1; return render(q, owner ? t.manage : t.guide); }
    const fleet = q.match(/\b([1-9]\d{0,3})\s*(?:cars?|vehicles?|cabs?|buses|వాహన|गाड़|வாகன|ವಾಹನ|$)/i);
    if (fleet && (!k || k === "fleet")) return render(q, t.fleet + " · " + fleet[1] + ". " + t.select);
    if (!k) { pending = q; return render(q, t.unknown); }
    topic = k;
    render(q, t[k + "Text"]);
  }
  async function online() {
    if (!pending || disposed) return;
    const q = pending;
    pending = "";
    const controller = request = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    note.textContent = "…";
    try {
      const result = await matchOnline(q, topic, controller.signal);
      if (!disposed && !controller.signal.aborted && Object.hasOwn(data.terms, result) && t[result + "Text"]) {
        topic = result;
        note.textContent = "";
        render("", t[result + "Text"]);
      } else if (!controller.signal.aborted) note.textContent = t.unknown;
    } catch {
      if (!disposed && request === controller && note.textContent === "…") note.textContent = t.offline;
    } finally { clearTimeout(timer); }
  }
  form.onsubmit = e => { e.preventDefault(); ask(input.value); };
  button(controls, t.read, () => speak(log.lastChild.textContent));
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (Speech) {
    button(controls, t.listen, () => {
      if (listening) { stop(); note.textContent = ""; return; }
      if (!window.confirm(t.browser)) return;
      stop();
      const rec = listening = new Speech();
      rec.lang = lang + "-IN";
      rec.continuous = false;
      rec.onresult = e => { if (listening === rec) ask(e.results[0][0].transcript, "", true); };
      rec.onerror = () => { if (listening === rec) note.textContent = t.voiceError; };
      rec.onend = () => { if (listening === rec) listening = null; };
      try { rec.start(); note.textContent = t.listen + "…"; }
      catch { listening = null; note.textContent = t.voiceError; }
    });
  }
  for (const k of ["role","phone","fuel","replace","tour","links","money","price","privacy","driver","fleet","import","booking"]) {
    button(topics, t[k], () => ask(t[k], k));
  }
  reset();
  return () => { disposed = true; stop(); root.replaceChildren(); };
}
