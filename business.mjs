// Shared between the website and Owner Admin. The public demo receives no
// credentials, account data or write callbacks.
export function matchTopic(terms, raw) {
  const text = raw.trim().toLowerCase().replace(/\s+/g," ");
  let best = "", score = 0;
  for (const [key, phrases] of Object.entries(terms)) {
    for (const phrase of phrases.split("|")) {
      const hit = /^[a-z -]+$/.test(phrase)
        ? new RegExp("(^|[^a-z])" + phrase + "s?([^a-z]|$)").test(text)
        : text.includes(phrase);
      let bonus = ["driver","fleet","role"].includes(key) ? 0 : 10;
      if (key==="fuel") bonus=16;
      if (key==="replace" || key==="tour") bonus=20;
      if (key==="money" && !["expenses","ఖర్చు"].includes(phrase)) bonus=14;
      if (key==="price" && phrase==="how much") bonus=1;
      const weight = phrase.length + bonus;
      if (hit && weight > score) { best = key; score = weight; }
    }
  }
  return best;
}

const limits = {size:9999,spend:100000000,rate:100,fee:10000000,budget:10000000};

export function projection({spend,rate,fee},t) {
  const gross = Math.round(spend * Math.round(rate*100) / 10000);
  const net = gross - fee;
  return [`₹${spend} × ${rate}% − ₹${fee}`, `${t.gross} ₹${gross}`,
    `${t.net} ₹${net} · ${t.annual} ₹${net*12}`,
    ...(fee ? [`ROI ${(100*net/fee).toFixed(1)}%`] : []), t.projection].join("\n");
}

function amount(q,field) {
  const s=q.toLowerCase().replace(/^(₹|rs\.?|inr)\s*|\s*(rupees|రూపాయలు|రూపాయల|रुपये)$/g,"");
  if (!/^(?:\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.\d{1,2})?\s*(?:%|percent|శాతం)?$/.test(s)) return null;
  if (field!=="rate" && /[.%]|percent|శాతం/.test(s)) return NaN;
  const n=Number(s.replace(/,|%|percent|శాతం/g,"").trim());
  return n>limits[field] || (!n && !["rate","fee"].includes(field)) ? NaN : n;
}

export function mountPartner(root, data, { language, routes, matchOnline, memory, quote, follow } = {}) {
  const lang = Object.hasOwn(data.words, language) ? language : "en";
  const t = data.words[lang];
  const owner = Boolean(routes);
  let step = -1, topic = "", pending = "", listening = null, request, disposed = false;
  let speaking = false, handsFree=false, talk, utterance;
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
  let field="", suggested="", values={}, subjects=[], compared=false;

  function extras() {
    if (step>=0) return;
    if(suggested)for(const answer of [t.yes,t.no]) button(options,answer,()=>ask(answer));
    if (field==="budget" || compared)button(options,t.revise,()=>{delete values.size;ask(t.revise,"deal");});
    if(field) button(options,t.stop,()=>{field="";render("",t.select);});
    for(const k of ["roi","deal","follow"]) {
      if (k==="follow" && !follow) continue;
      if (k==="deal" && !quote) continue;
      button(options,t[k],()=>ask(t[k],k));
    }
    if (compared || topic==="price") link(options,t.support,"mailto:support@hushmile.com");
    if(!memory || owner) return;
    if (subjects.length || Object.keys(values).length) button(options,t.save,()=>{
      if (!window.confirm(t.local)) return;
      try {
        memory.save({subjects,values,field,until:Date.now()+90*86400000});
        render("",t.saved);
      } catch {note.textContent=t.unavailable;}
    });
    if(memory.read()){
      button(options,t.resume,()=>{
        const saved=memory.read();
        if(!saved) return reset();
        reset();
        subjects=Array.isArray(saved.subjects)?saved.subjects.filter(k=>Object.hasOwn(data.terms,k)&&t[k+"Text"]).slice(-6):[];
        topic=subjects.at(-1)||"";
        for(const [k,max] of Object.entries(limits)){
          const v=saved.values?.[k];
          if(Number.isFinite(v)&&v>=0&&v<=max)values[k]=v;
        }
        field=Object.hasOwn(limits,saved.field)?saved.field:"";
        if(field==="fee" && values.rate==null || ["rate","fee"].includes(field)&&values.spend==null || field==="budget"&&!values.size) field="";
        const lines=[subjects.map(k=>t[k]).join(" · ")];
        if(values.size)lines.push(t.fleet+" · "+values.size);
        if(values.budget)lines.push(t.deal+" · ₹"+values.budget);
        if(!field && values.spend && values.rate!=null && values.fee!=null)lines.push(projection(values,t));
        lines.push(t[field]||t[topic+"Text"]||t.select);
        render(t.resume,lines.filter(Boolean).join("\n"));
      });
      button(options,t.forget,()=>{
        try{memory.clear();reset();}catch{note.textContent=t.unavailable;}
      });
    }
  }

  async function requestOffer(q) {
    const controller=request=new AbortController();
    const timer=setTimeout(()=>controller.abort(),10000);
    note.textContent="…";
    try {
      const {offer}=await quote({fleet:values.size,budget:values.budget},controller.signal);
      if(disposed||request!==controller||controller.signal.aborted)return;
      compared=true;
      const answer=offer ? [
        offer.name+" · "+(offer.yearly?t.yearly:t.monthly)+" ₹"+offer.total+
        (offer.yearly?" (≈ ₹"+(offer.total/12).toFixed(2)+" × 12)":""),
        offer.fits?t.fits:t.over
      ].join("\n") : t.priceText;
      note.textContent="";
      suggested="setup";
      render(q,answer+"\n"+t.toSetup);
    } catch {
      if(!disposed && request===controller)note.textContent=t.unavailable;
    } finally { clearTimeout(timer); }
  }

  function reminder() {
    stop();
    options.replaceChildren();
    add(options,"p",t.delay);
    const email=add(options,"input","");
    email.type="email";
    email.placeholder="Email";
    email.setAttribute("aria-label","Email");
    email.maxLength=254;
    email.required=true;
    const choice=add(options,"select","");
    choice.setAttribute("aria-label",t.delay);
    for(const n of [1,3,7])add(choice,"option",String(n));
    const ok=button(options,t.follow,async()=>{
      if(!email.reportValidity())return;
      ok.disabled=true;
      const controller=request=new AbortController();
      const timer=setTimeout(()=>controller.abort(),20000);
      try{
        await follow({action:"request",email:email.value.trim(),days:Number(choice.value),lang,consent:true},controller.signal);
        if(!disposed && request===controller) render("",t.checkMail);
      }catch{if(!disposed && request===controller){note.textContent=t.unavailable;ok.disabled=false;}}
      finally{clearTimeout(timer);}
    });
    button(options,t.back,()=>{stop();render("",t.select);});
    email.focus();
  }

  function sales(q,key) {
    if(!key && field){
      const n=amount(q,field);
      if(n!==null) {
        if(!Number.isFinite(n)){render("",t[field]);return true;}
        values[field]=n;
        const done=field;
        field=({size:"budget",spend:"rate",rate:"fee"})[field]||"";
        if(done==="budget")void requestOffer(q);
        else if(field)render(q,t[field]);
        else {suggested="deal";render(q,projection(values,t)+"\n"+t.toDeal);}
        return true;
      }
    }
    let intent=key||matchTopic(data.salesTerms,q);
    const reply=q.toLowerCase().replace(/[.?!।]+$/,"").trim();
    const consent=Object.keys(data.consent).find(k=>data.consent[k].split("|").includes(reply));
    const next=suggested;
    suggested="";
    if(!key && next && (consent || intent==="again")) {
      if(consent==="no") {render(q,t.another);return true;}
      ask(q,next,speaking);
      return true;
    }
    if(!["roi","deal","follow","resistance","costConcern"].includes(intent))return false;
    field=topic="";
    compared=false;
    if(intent==="follow" && follow)reminder();
    else if(intent==="deal" && quote){
      delete values.budget;
      field=values.size?"budget":"size";
      render(q,(values.size?t.fleet+" · "+values.size+"\n":"")+t[field]);
    }else if(intent==="roi"){
      delete values.spend;
      delete values.rate;
      delete values.fee;
      field="spend";
      render(q,t.spend);
    }
    else {
      suggested=data.next[intent]||"";
      render(q,["follow","deal"].includes(intent)?t.priceText:t[intent]+"\n"+(suggested==="roi"?t.toRoi:t.toDemo));
    }
    return true;
  }
  function speak(answer) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { note.textContent = t.voiceError; return; }
    utterance=null;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(answer);
    u.lang = lang + "-IN";
    utterance=u;
    u.onerror=()=>{if(!disposed && utterance===u){stop();note.textContent=t.voiceError;}};
    u.onend=()=>{if(!disposed && handsFree && utterance===u){utterance=null;listen();}};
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
    extras();
    if (pending) {
      link(options, t.support, "mailto:support@hushmile.com");
      if (matchOnline) button(options, t.cloud, online);
    }
  }
  function reset() {
    stop();
    suggested=field=""; values={}; subjects=[]; compared=false;
    step = -1; topic = pending = input.value = note.textContent = "";
    log.replaceChildren();
    render("", owner ? t.select : t.start);
  }
  function demo(index) {
    const read=speaking; stop(handsFree); speaking=read; pending = suggested = field = "";
    step = index;
    topic = data.demo[index];
    render(t.demo + " · " + (step + 1) + "/" + data.demo.length + " · " + t[topic], t[topic + "Text"]);
  }
  function stop(keep=false) {
    if(!keep){
      handsFree=false;
      if(talk){talk.textContent=t.conversation;talk.setAttribute("aria-pressed","false");}
    }
    utterance=null;
    request?.abort(); request=null;
    speaking = false;
    const current=listening; listening=null;current?.abort();
    window.speechSynthesis?.cancel();
  }
  function ask(raw, key = "", voice = false) {
    const q = raw.trim().slice(0, 500);
    if (!q || disposed) return;
    stop(voice && handsFree);
    speaking = voice;
    note.textContent = "";
    input.value = pending = "";
    if (q === t.reset || step>=0 && q===t.finish) return reset();
    if(q===t.stop || q.toLowerCase()==="cancel"){field="";return render("",t.select);}
    if (step >= 0 && q.toLowerCase() === t.next.toLowerCase() && step + 1 < data.demo.length) return demo(step + 1);
    if(step<0 && sales(q,key))return;
    const k = key || matchTopic(data.terms, q);
    if(field && !k)return render("",t[field]);
    if (k === "demo") return demo(0);
    if (k === "setup" && step >= 0) return render(q, t.guide);
    if (k === "setup") { step = -1; return render(q, owner ? t.manage : t.guide); }
    const fleet = q.match(/\b([1-9]\d{0,3})\s*(?:cars?|vehicles?|cabs?|buses|వాహన|गाड़|வாகன|ವಾಹನ|$)/i);
    if(step<0 && fleet && (fleet[0].trim()!==fleet[1] || /^\d+$/.test(q)))values.size=Number(fleet[1]);
    if (fleet && (!k || k === "fleet")) return render(q, t.fleet + " · " + fleet[1] + ". " + t.select);
    if (!k) { pending = q; return render(q, t.unknown); }
    topic = k;
    if(step<0) subjects=[...subjects.filter(v=>v!==k),k].slice(-6);
    suggested=step<0&&!field?data.next[k]||"":"";
    const prompt=suggested?t["to"+suggested[0].toUpperCase()+suggested.slice(1)]:t.another;
    render(q, t[k + "Text"]+(step<0?"\n"+(t[field]||prompt):""));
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
  button(controls, t.read, () => {stop();speak(log.lastChild.textContent);});
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  function listen() {
    if(!Speech || disposed || document.hidden || listening)return;
    const rec = listening = new Speech();
    rec.lang=lang+"-IN";
    rec.continuous=false;
    rec.onresult=e=>{
      if(listening!==rec || disposed)return;
      listening=null;
      const heard=e.results[0][0];
      const q=heard.transcript.trim();
      if([t.stop.toLowerCase(),"stop","ఆపు","స్టాప్"].includes(q.toLowerCase())){
        stop();note.textContent="";return;
      }
      if(heard.confidence>0 && heard.confidence<0.55){
        stop();input.value=q;note.textContent=t.review;return;
      }
      ask(q,"",true);
    };
    rec.onerror=rec.onend=()=>{
      if(listening!==rec)return;
      listening=null;stop();note.textContent=t.voiceError;
    };
    try{rec.start();note.textContent=t.listen+"…";}
    catch{listening=null;stop();note.textContent=t.voiceError;}
  }
  if(Speech && !owner){
    button(controls,t.listen,()=>{
      if (listening) {stop();note.textContent="";return;}
      if (!window.confirm(t.browser))return;
      stop();listen();
    });
    if(window.speechSynthesis && window.SpeechSynthesisUtterance) {
      talk=button(controls,t.conversation,()=>{
        if(handsFree){stop();note.textContent="";return;}
        if(!window.confirm(t.notice+" "+t.browser))return;
        stop();handsFree=speaking=true;
        talk.textContent=t.stop;
        talk.setAttribute("aria-pressed","true");
        speak(log.lastChild.textContent);
      });
      talk.setAttribute("aria-pressed","false");
    }
  }
  function visibility(){if(document.hidden)stop();}
  document.addEventListener("visibilitychange",visibility);
  input.addEventListener("focus",()=>{if(handsFree||listening)stop();});
  for (const k of ["role","phone","fuel","replace","tour","links","money","price","privacy","driver","fleet","import","booking"]) {
    button(topics, t[k], () => ask(t[k], k));
  }
  reset();
  return () => { document.removeEventListener("visibilitychange",visibility); disposed = true; stop(); root.replaceChildren(); };
}
