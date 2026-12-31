import { itineraryGroups, sendFuelObservation, staleMarker } from "./hushmile-viewer.js";
import { createMap } from "./map-view.js";
import { mapConfig } from "./map-config.js";
import { bareCode, clock, DROP_EVERY_MS, dropCard, dropDone, language, openDropFile, photoKey, tripCard, LANGUAGES, linkKeyText, load, mapAgeLine, pickLanguage, readDrop, readInput, setLanguage, t, oneAtATime, WAKE_DELAY_MS, wakeTopics, wakeUrl } from "./hushmile-viewer.js";
import { checkHash, rememberKey, rememberFamilyKey } from "./passkeys.js";
import { CHECK_STRINGS } from "./check-i18n.js";
import { alertsOff, alertsOn, nightView, pageFor, PASS_EVERY_MS, passLine, pushSupport, readPass, sendCheckin, stopLines, w as w114, cabLines, quietView, enquiryProblem, sendEnquiry } from "./gaps114.js";
import { LANGUAGE_INFO } from "./i18n.js";
import { readReplay, replayButton, replayError, replayLines, rw, svgDataUrl } from "./replay1214.js";
import { agencyName, bookedWith, footerParts, officeCall, reachedView, shareNote, shareOut } from "./family-ux.js";
import { whenSettled } from "./net1214.js";
import { appFirst, appWords, openAppLink, playLink } from "./appfirst.js";

const bands = { calm: "toneCalm", checkin: "toneCheckin", help: "toneHelp", quiet: "toneQuiet" };
const NAMES = Object.fromEntries(LANGUAGES.map((code) => [code, LANGUAGE_INFO[code].label]));
const $ = (id) => document.getElementById(id);
let timer = null;
let current = null;
let currentKey = null;
let shownState = null;
// The first reads of the link this page was opened with (see the last lines).
let firstReads = [];

function readSaved() {
  try {
    return localStorage.getItem("hushmile-lang");
  } catch {
    return null;
  }
}

/** Static words on the page, in the chosen language. */
function paintPage() {
  document.documentElement.lang = language();
  document.title = t.webTitle();
  $("code-label").textContent = t.journeyCode();
  $("open").textContent = t.webOpen();
  $("note-text").textContent = `${t.webNote()} `;
  $("privacy").textContent = t.privacy();
  $("lang-label").textContent = t.language();
  $("legend-planned-text").textContent = t.mapLegendPlanned();
  $("legend-driven-text").textContent = t.mapLegendDriven();
  labelMap();
  $("share-btn").textContent = w114("shareBtn");
  $("honest-title").textContent = w114("honestTitle");
  $("honest-body").textContent = w114("honestBody");
  paintBrand();
  const select = $("lang");
  select.replaceChildren();
  for (const code of ["system", ...LANGUAGES]) {
    const option = document.createElement("option");
    option.value = code;
    option.textContent = code === "system" ? t.languageSystem() : NAMES[code];
    select.append(option);
  }
  select.value = readSaved() || "system";
}

// The map and its buttons, in the page's language, for screen readers
// (MapLibre and Leaflet name their zoom buttons in English).
function labelMap() {
  $("map").setAttribute("aria-label", t.mapLabel());
  const name = (selector, text) => {
    for (const el of $("map").querySelectorAll(selector)) {
      el.setAttribute("aria-label", text);
      el.title = text;
    }
  };
  name(".hm-fit", t.mapShowRoute());
  name(".maplibregl-ctrl-zoom-in, .leaflet-control-zoom-in", t.mapZoomIn());
  name(".maplibregl-ctrl-zoom-out, .leaflet-control-zoom-out", t.mapZoomOut());
}

/** UX-32: the start page is a plain heading over the code box and Open,
 * not a status card that looks like an input. */
function showEnter() {
  $("enter").textContent = t.webEnter();
  $("enter").hidden = false;
  $("status").hidden = true;
  $("office-call").hidden = true;
  hideWitness();
  paintEnding(null);
}

/** strip: "Can't refresh, showing 4:12 pm" while the last good status stays. */
let sentAt = 0;
let witnessBusy = false;
let generation = 0;
function hideWitness() {
  $("verify-fuel").hidden = true;
  $("verify-fuel").open = false;
  $("verify-result").textContent = "";
  witnessBusy = false;
  sentAt = 0;
}
function paintWitness(state, stale) {
  const panel = $("verify-fuel");
  panel.hidden = Boolean(stale || !state.verifyWitness || !state.linkKey);
  if (panel.hidden) return;
  $("verify-label").textContent = t.vWitness();
  $("verify-info").textContent = t.vWitnessInfo();
  $("verify-yes").textContent = t.expYes();
  $("verify-no").textContent = t.expNo();
  const done = Date.now() - sentAt < 300000;
  for (const id of ["verify-yes", "verify-no"]) $(id).disabled = done || witnessBusy;
  $("verify-result").textContent = done ? t.dialogDone() : "";
}
async function observeFuel(yes) {
  const view = generation, spot = shownState;
  if (witnessBusy || !spot?.verifyWitness || $("verify-fuel").hidden || Date.now() - sentAt < 300000) return;
  witnessBusy = true;
  paintWitness(spot, "");
  const ok = await sendFuelObservation(current, spot.linkKey, yes);
  if (view !== generation) return;
  witnessBusy = false;
  if (ok) sentAt = Date.now();
  if (!shownState || $("verify-fuel").hidden) return;
  paintWitness(shownState, "");
  if (!ok) $("verify-result").textContent = t.deskErrFailed();
}
$("verify-yes").addEventListener("click", () => observeFuel(true));
$("verify-no").addEventListener("click", () => observeFuel(false));

function show(state, strip = "") {
  paintWitness(state, strip);
  shownState = state;
  $("enter").hidden = true;
  $("status").hidden = false;
  // UX-03/31: waiting is grey and says so; the advice is normal text.
  const waiting = state.waiting === true;
  $("status").classList.toggle("waiting", waiting);
  $("status").style.setProperty("--tone", `var(--${state.tone})`);
  $("status").style.setProperty("--tone-g", `var(--${state.tone}-g)`);
  const reached = waiting ? null : reachedView(state);
  paintMilestone(state, waiting, reached);
  paintEnding(reached);
  // A late trip is amber like a check-in, but its band says what it is.
  $("band").textContent = state.band ? state.band : waiting ? t.waitingLabel() : state.arrived ? t.webReachedDest() : state.title === "Delayed" ? t.webBandLate() : bands[state.tone] ? t[bands[state.tone]]() : t.webJourney();
  $("sentence").textContent = state.sentence;
  $("body").textContent = state.body || "";
  $("body").hidden = !state.body;
  $("status").querySelector(".facts").hidden = waiting;
  $("honest").hidden = waiting;
  $("last").textContent = t.lastUpdate({ at: state.lastUpdate ? `${clock(state.lastUpdate)} · ${t.minAgo({ n: Math.floor((Date.now() - state.lastUpdate) / 60000) })}` : t.notYetReceived() });
  // The km left is on the stone now; the fact stays only when no stone shows.
  $("left").textContent = state.kmLeft != null && !(state.totalKm > 0) ? t.kmLeft({ km: kmFigure(state.kmLeft) }) : "";
  const roads = $("roads");
  roads.replaceChildren(...(state.roads || []).map((line) => Object.assign(document.createElement("div"), { textContent: line })));
  roads.hidden = !(state.roads || []).length;
  $("not-from-phone").textContent = state.notFromPhone || "";
  $("not-from-phone").hidden = !state.notFromPhone;
  paintSos(state.sos || null);
  paintAppFirst(!!state.sos);
  paintHelp(state.help || null);
  $("days").textContent = state.days || "";
  $("days").hidden = !state.days;
  paintItinerary(state.itinerary || []);
  paintEvents(state.timeline && state.timeline.length ? state.timeline : state.events || [], state.timeline && state.timeline.length ? t.webTlTitle() : "");
  paintAgency(state.agency || null);
  paintOfficeCall(officeCall(state));
  paintBrand();
  $("dc").textContent = state.driverChanged || "";
  $("dc").hidden = !state.driverChanged;
  $("share-until").textContent = state.shareUntil || "";
  $("share-until").hidden = !state.shareUntil;
  // App 1.1.5: the speed now, while the update is live.
  $("speed").textContent = state.speed != null && !waiting ? t.webSpeedNow({ kmh: state.speed }) : "";
  $("speed").hidden = !$("speed").textContent;
  const locSrcEl = $("loc-src");
  if (locSrcEl) {
    locSrcEl.textContent = state.locSource && !waiting ? state.locSource : "";
    locSrcEl.hidden = !locSrcEl.textContent;
  }
  $("battery").textContent = state.battery != null ? (state.charging ? t.batteryCharging({ n: state.battery }) : t.batteryPct({ n: state.battery })) : "";
  drawMap(state.map || null);
}

const kmFigure = (km) => (km < 10 ? km.toFixed(1) : String(Math.round(km)));

/** Milestone redesign: the roadside km stone (km left), the reach-by time and
 * the road strip from start to end, in the trip's state colour, as in the app. */
function paintMilestone(state, waiting, reached = null) {
  const stone = $("ms-stone");
  const hasKm = !waiting && state.kmLeft != null && !state.arrived;
  stone.hidden = !hasKm && !reached;
  // 13 Dec 2026: on arrival the stone turns green and shows the time.
  stone.classList.toggle("reached", !!reached);
  if (reached) {
    $("ms-km").textContent = reached.time || "✓";
    $("ms-unit").textContent = reached.label;
    stone.setAttribute("aria-label", reached.aria);
  } else if (hasKm) {
    const fig = kmFigure(state.kmLeft);
    $("ms-km").textContent = fig;
    $("ms-unit").textContent = t.msKm();
    stone.setAttribute("aria-label", state.to ? t.msKmLeftTo({ km: fig, place: state.to }) : t.kmLeft({ km: fig }));
  }
  const reach = $("ms-reach");
  reach.hidden = !(state.live && state.etaAt);
  if (!reach.hidden) {
    $("ms-reach-lead").textContent = t.msReachBy();
    $("ms-reach-time").textContent = clock(state.etaAt);
  }
  const strip = $("ms-strip");
  const total = state.totalKm;
  strip.hidden = waiting || !(total > 0) || state.kmLeft == null;
  if (strip.hidden) return;
  const done = Math.min(1, Math.max(0, (total - state.kmLeft) / total));
  $("ms-done").style.width = `${(done * 100).toFixed(1)}%`;
  $("ms-dot").style.left = `${(done * 100).toFixed(1)}%`;
  strip.classList.toggle("stale", !state.live);
  strip.setAttribute("role", "img");
  strip.setAttribute("aria-label", t.msKmDone({ km: kmFigure(total - state.kmLeft) }));
  $("ms-from").textContent = state.from || "";
  $("ms-to").textContent = state.to || "";
}

/** The company trip's stops in order; a tick once the driver reached one. */
function paintItinerary(rows) {
  const box = $("itin");
  if (!box) return;
  box.hidden = !rows.length;
  if (!rows.length) return box.replaceChildren();
  const groups = itineraryGroups(rows);
  const sections = groups.map(({ day, stops }) => {
    const section = document.createElement("section");
    const list = document.createElement("ol");
    if (day || groups.length > 1) {
      const heading = Object.assign(document.createElement("h3"), {
        className: "itin-day", textContent: day ? t.webItinDay({ n: String(day) }) : t.webItinUnassigned()
      });
      section.append(heading);
    }
    for (const r of stops) {
      const li = document.createElement("li");
      li.className = r.reached ? "done" : "";
      li.append(Object.assign(document.createElement("span"), { className: "place", textContent: r.place }));
      if (r.when) li.append(Object.assign(document.createElement("span"), { className: "when", textContent: r.when }));
      list.append(li);
    }
    section.append(list);
    return section;
  });
  box.replaceChildren(Object.assign(document.createElement("div"), { className: "itin-title", textContent: t.webItinTitle() }), ...sections);
}

/** The trip's timeline (wave 4), oldest first; help rows stand out. */
function paintEvents(rows, title = "") {
  const box = $("events");
  if (!box) return;
  box.hidden = !rows.length;
  if (!rows.length) return box.replaceChildren();
  const list = document.createElement("ul");
  for (const r of rows) list.append(Object.assign(document.createElement("li"), { textContent: r.text, className: r.alert ? "alert" : "" }));
  box.replaceChildren(...(title ? [Object.assign(document.createElement("div"), { className: "itin-title", textContent: title })] : []), list);
}

/** The trip's booking reference and the pickup pin. Who booked it is at the
 * top of the page now, and the office phone is its own button under the card. */
function paintAgency(card) {
  const box = $("agency");
  if (!box) return;
  const parts = [];
  for (const line of card ? [card.ref, card.pickup] : []) if (line) parts.push(Object.assign(document.createElement("div"), { textContent: line }));
  const links = document.createElement("div");
  links.className = "links";
  if (card && card.map) links.append(link(card.map));
  if (links.childElementCount) parts.push(links);
  box.hidden = !parts.length;
  box.replaceChildren(...parts);
}

/** "Call the office" as a 48px button under the status card: only the travel
 * office's phone (the driver's and traveller's stay in the SOS banner). */
function paintOfficeCall(call) {
  const a = $("office-call");
  a.hidden = !call;
  if (!call) return a.removeAttribute("href");
  a.textContent = call.label;
  a.href = call.href;
}

/** "Booked with {agency}" under the header, and the footer line. */
function paintBrand() {
  const agency = agencyName(shownState && !$("status").hidden ? shownState : null, familyKey ? lastPass : null);
  const booked = bookedWith(agency);
  $("booked-with").textContent = booked;
  $("booked-with").hidden = !booked;
  const foot = footerParts(agency);
  $("sent-by-text").textContent = `${foot.lead} `;
  $("get-app").textContent = foot.link;
  $("get-app").href = foot.href;
}

/** The Share button under the arrival sentence; the book-again card joins
 * the status card so the page reads as one ending. */
function paintEnding(reached) {
  const box = $("ending");
  const was = !box.hidden;
  box.hidden = !reached;
  if (!reached || !was) $("share-note").hidden = true;
  joinAgain();
}

function joinAgain() {
  const joined = !$("ending").hidden && !$("again").hidden;
  $("status").classList.toggle("joined", joined);
  $("again").classList.toggle("joined", joined);
  $("again-title").hidden = joined;
}

$("share-btn").addEventListener("click", async () => {
  const reached = shownState ? reachedView(shownState) : null;
  if (!reached) return;
  const btn = $("share-btn");
  btn.disabled = true;
  const note = shareNote(await shareOut(reached.share));
  btn.disabled = false;
  $("share-note").textContent = note;
  $("share-note").hidden = !note;
});

const link = ({ label, href }) => Object.assign(document.createElement("a"), { textContent: label, href, rel: "noopener" });

/** The SOS banner, until the traveller taps "I'm safe now". */
// App 1.1.5: on Android a family journey opens in the app. The page keeps
// reading the journey behind this screen, so an SOS still shows at once.
let appFirstHash = "";
let appFirstSos = false;
function paintAppFirst(sos = appFirstSos) {
  appFirstSos = sos;
  const on = !!appFirstHash && appFirst({ ua: globalThis.navigator?.userAgent, code: current, sos });
  document.body?.classList.toggle("af", on);
  const box = $("app-first");
  if (!box) return;
  box.hidden = !on;
  if (!on) return;
  const words = appWords(language());
  $("af-title").textContent = words.title;
  $("af-body").textContent = words.body;
  $("af-open").textContent = words.open;
  $("af-open").href = openAppLink(appFirstHash);
  $("af-install").textContent = words.install;
  $("af-install").href = playLink(appFirstHash);
  $("af-note").textContent = words.note;
}

function paintSos(sos) {
  $("sos").hidden = !sos;
  if (!sos) return;
  $("sos-title").textContent = sos.title;
  $("sos-lead").textContent = sos.lead || "";
  $("sos-lead").hidden = !sos.lead;
  $("sos-body").textContent = sos.body;
  $("sos-coords").hidden = !sos.coords;
  $("sos-pin").textContent = sos.coords || "";
  const copy = $("sos-copy");
  copy.textContent = sos.copy;
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(sos.coords);
      copy.textContent = sos.copied;
      setTimeout(() => { copy.textContent = sos.copy; }, 2000);
    } catch { /* the text can still be selected and copied by hand */ }
  };
  $("sos-sub").textContent = sos.noPhone ? `${sos.sub} ${sos.noPhone}` : sos.sub;
  $("sos-call").replaceChildren(...[sos.call].filter(Boolean).map(link));
  $("sos-links").replaceChildren(...[sos.map, sos.dial].filter(Boolean).map(link));
}

/** Help on the route: dial links (the phone's dialler opens; nothing is
 * called by itself) and map searches near the last position. */
function paintHelp(help) {
  $("help").hidden = !help;
  if (!help) return;
  $("help-title").textContent = t.helpOnRoute();
  $("help-links").replaceChildren(...help.dial.map(link));
  $("help-search").replaceChildren(...help.search.map(link));
  $("help-note").textContent = t.dialNote();
}

// ---- Map (map-view.js: MapLibre + OpenFreeMap; Leaflet + OSM without WebGL)
// Blue line: the planned route. Green: the road taken so far (the trail the
// phone sent), with dots. The marker: the last known place, its heading and
// how sure the phone was (the halo).
let mapView = null;
let mapStarting = null;

/** The older raster map, kept for browsers without WebGL. */
function leafletMap(el) {
  const L = globalThis.L;
  if (!L) return null;
  const map = L.map(el, { zoomControl: true, attributionControl: true });
  L.tileLayer(mapConfig.rasterTiles, {
    maxZoom: 19,
    // OSM's tile policy asks for a Referer; send only the site, never a path.
    referrerPolicy: "strict-origin",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  const layers = L.layerGroup().addTo(map);
  let fitted = false;
  let bounds = [];
  const fit = () => {
    if (bounds.length === 1) map.setView(bounds[0], 13);
    else if (bounds.length) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 14 });
  };
  const c = mapConfig.colors;
  return {
    engine: "leaflet",
    fit,
    reset: () => (fitted = false),
    draw(data, label) {
      layers.clearLayers();
      bounds = [];
      if (data.route.length > 1) {
        L.polyline(data.route, { color: "#fff", weight: 8, opacity: 0.9 }).addTo(layers);
        L.polyline(data.route, { color: c.route, weight: 5, opacity: 0.8 }).addTo(layers);
        bounds.push(...data.route);
      }
      const driven = [...data.trail.map(([lat, lng]) => [lat, lng]), ...(data.last ? [[data.last.lat, data.last.lng]] : [])];
      if (driven.length > 1) L.polyline(driven, { color: c.driven, weight: 4, opacity: 0.95 }).addTo(layers);
      for (const [lat, lng] of data.trail) {
        L.circleMarker([lat, lng], { radius: 4, color: "#fff", fillColor: c.driven, fillOpacity: 0.85, weight: 1.5 }).addTo(layers);
      }
      if (data.last) {
        const stale = staleMarker(data);
        if (data.last.acc) L.circle([data.last.lat, data.last.lng], { radius: data.last.acc, color: stale ? c.stale : (data.last.src === "network" ? "#d97706" : c.driven), weight: 1, fillOpacity: data.last.src === "network" ? 0.18 : 0.14 }).addTo(layers);
        const mark = Array.isArray(data.last.mark) ? data.last.mark : [data.last.lat, data.last.lng];
        L.circleMarker(mark, { radius: 9, color: "#fff", weight: 3, fillColor: stale ? c.stale : c.driven, fillOpacity: 1 })
          .bindTooltip(label, { permanent: true, direction: "top", offset: [0, -10] })
          .addTo(layers);
        bounds.push([data.last.lat, data.last.lng]);
      }
      if (!fitted && bounds.length) {
        // Fit once; after that keep the family's own zoom and pan.
        fit();
        fitted = true;
      }
      map.invalidateSize();
    },
  };
}

async function drawMap(data) {
  const box = $("map-box");
  if (!data) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  if (!mapView) {
    mapStarting ??= createMap($("map"), { leaflet: leafletMap });
    mapView = await mapStarting;
    if (!mapView) {
      box.hidden = true;
      return;
    }
    labelMap();
  }
  const label = data.last ? mapAgeLine(data.last.at) : "";
  mapView.draw(data, label);
  $("legend-planned").hidden = data.route.length < 2;
  $("legend-driven").hidden = data.trail.length === 0;
  $("map-note").textContent = label;
}

// One read at a time: a push and the minute's poll can land together. A
// read asked for while one runs is done once, right after it (it may hold
// a newer update), for the journey asked for last.
const refresh = oneAtATime((code) => readOnce(code));

async function readOnce(code) {
  try {
    // With the key from the link; a code-only link asks the server for it.
    const state = await load(code, globalThis.fetch, Date.now(), currentKey || undefined);
    if (passStopped()) return showPassStopped();
    if (!state) {
      show({ tone: "quiet", sentence: t.codeNotOpen(), lastUpdate: null, kmLeft: null, battery: null });
      return;
    }
    show(state);
    listen(code, state.linkKey);
  } catch {
    show({ tone: "quiet", sentence: t.webRelayFail(), lastUpdate: null, kmLeft: null, battery: null });
  }
}

// The travel desk passenger's drop-off code (app 1.1.1): read with the key
// from the link every few minutes until the driver has checked it.
let dropKey = null;
let dropTimer = null;
let lastDrop = null;
function paintDrop() {
  const card = dropCard(lastDrop);
  $("drop").hidden = !card;
  if (!card) return;
  $("drop-title").textContent = card.title;
  $("drop-code").textContent = card.code;
  $("drop-code").hidden = !card.code;
  $("drop-body").textContent = card.body;
  // 1.1.3: once the trip is over, the passenger may rate it (agency only).
  const rate = $("drop-rate");
  rate.hidden = !(dropKey && lastDrop && lastDrop.state === "verified");
  rate.href = `./check.html#r${dropKey || ""}`;
  rate.textContent = (CHECK_STRINGS[language()] || CHECK_STRINGS.en).rTitle;
  paintTrip();
}
// API 1.6.3: what the office shared for the trip (documents, pickups, photo).
function paintTrip() {
  const card = tripCard(lastDrop);
  $("trip").hidden = !card;
  if (!card) return;
  const img = $("trip-photo");
  img.hidden = !card.photo;
  $("trip-photo-title").hidden = !card.photo;
  if (card.photo) {
    $("trip-photo-title").textContent = card.photo.title;
    img.alt = card.photo.alt;
    if (photoKey(img.getAttribute("src")) !== photoKey(card.photo.url)) img.src = card.photo.url;
  }
  $("trip-pickups").hidden = !card.pickups;
  $("trip-pickups").textContent = card.pickups;
  $("trip-files-title").hidden = !card.files.length;
  $("trip-files-title").textContent = card.filesTitle;
  $("trip-files-hint").hidden = !card.files.length;
  $("trip-files-hint").textContent = card.filesHint;
  const list = $("trip-files");
  list.replaceChildren(...card.files.map((f) => {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = f.title;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = f.open;
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      // Open the tab inside the tap itself: a tab opened after the network
      // wait is stopped by popup blockers (Safari on iPhone).
      let tab = null;
      try { tab = window.open("", "_blank"); } catch {}
      if (tab) { try { tab.opener = null; } catch {} }
      const url = await openDropFile(dropKey, f.id);
      btn.disabled = false;
      $("trip-note").hidden = !!url;
      $("trip-note").textContent = url ? "" : t.webTfFail();
      if (!url) { if (tab) tab.close(); return; }
      // A real link the person can tap again while it is valid (a few minutes).
      const a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "drop-rate";
      a.textContent = f.open;
      btn.replaceWith(a);
      if (tab) tab.location.replace(url);
      else a.click();
    });
    li.append(name, " ", btn);
    return li;
  }));
}
async function refreshDrop() {
  if (!dropKey) return;
  const got = await readDrop(dropKey);
  if (got) lastDrop = got;
  // The drop-off-only page has nothing else on it: say it keeps trying.
  else if (!lastDrop && !current) $("sentence").textContent = t.webDropRetry();
  paintDrop();
  if (dropDone(lastDrop)) clearInterval(dropTimer);
}
function startDrop(key) {
  clearInterval(dropTimer);
  dropKey = key || null;
  if (dropKey) { try { rememberKey(localStorage, dropKey); } catch {} }
  lastDrop = null;
  paintDrop();
  if (!dropKey) return;
  const read = refreshDrop();
  firstReads?.push(read);
  dropTimer = setInterval(() => {
    if (!document.hidden) refreshDrop();
  }, DROP_EVERY_MS);
}

// ---- Family pass (app 1.1.4, API 1.6.9) ------------------------------------
// Until when the link works; turned off or ended stops the trip on this page.
// Browser alerts (opt-in), the night check-in and stop times ride on it.
let familyKey = null;
let familyTimer = null;
let lastPass = null;
let alertsState = "";
const passStopped = () => !!familyKey && !!lastPass && (lastPass.state === "off" || lastPass.state === "expired");

function showPassStopped() {
  paintAgain(lastPass);
  paintReplay(lastPass);
  clearInterval(timer);
  for (const s of streams) s.close();
  streams = [];
  streamFor = "";
  current = null;
  hideWitness();
  for (const id of ["map-box", "help", "sos", "trip", "night", "stops", "pass"]) $(id).hidden = true;
  // Not "Waiting": nothing more is coming on this link.
  show({ tone: "quiet", band: t.webBandStopped(), sentence: passLine(lastPass), lastUpdate: null, kmLeft: null, battery: null });
}

function paintFamily() {
  const box = $("pass");
  const pass = familyKey ? lastPass : null;
  paintBrand();
  box.hidden = !pass || pass.state === "unknown";
  $("night").hidden = true;
  $("stops").hidden = true;
  paintAgain(pass);
  paintReplay(pass);
  if (box.hidden) return;
  if (passStopped()) return showPassStopped();
  $("pass-line").textContent = passLine(pass);
  // App 1.1.4 story items 1 and 2: who drives now, and an honest line about
  // the last update ("No update for 25 min" in amber once it is silent).
  const cab = cabLines(pass);
  $("cab-line").hidden = !cab;
  $("cab-changed").hidden = !cab || !cab.changed;
  if (cab) { $("cab-line").textContent = cab.now; $("cab-changed").textContent = cab.changed; }
  const quiet = quietView(pass, Date.now(), passReadAt);
  $("quiet").hidden = !quiet || !quiet.quiet;
  $("heard-line").hidden = !quiet || quiet.quiet;
  if (quiet && quiet.quiet) { $("quiet-title").textContent = quiet.title; $("quiet-body").textContent = quiet.body; }
  else if (quiet) $("heard-line").textContent = quiet.title;
  // Browser alerts: only when the server has them set up.
  const support = pushSupport();
  const alerts = $("alerts");
  alerts.hidden = !pass.push || support === "no";
  if (!alerts.hidden) {
    $("alerts-hint").textContent = support === "ios" ? w114("alertsIos") : w114("alertsHint");
    const btn = $("alerts-btn");
    btn.hidden = support !== "ok";
    btn.textContent = alertsState === "on" ? w114("alertsOff") : w114("alertsOn");
    const note = { on: w114("alertsDone"), blocked: w114("alertsBlocked"), fail: w114("alertsFail") }[alertsState] || "";
    $("alerts-note").textContent = note;
    $("alerts-note").hidden = !note;
  }
  const night = nightView(pass.night);
  $("night").hidden = !night;
  if (night) {
    $("night-title").textContent = night.title;
    $("night-line").textContent = night.line;
    $("night-btn").hidden = !night.button;
    $("night-btn").textContent = w114("checkinBtn");
  }
  const lines = stopLines(pass.stops || []);
  $("stops").hidden = !lines.length;
  $("stops-title").textContent = w114("stopsTitle");
  $("stops-list").replaceChildren(...lines.map((l) => {
    const li = document.createElement("li");
    li.className = l.done ? "done" : "";
    li.append(Object.assign(document.createElement("span"), { textContent: l.name }), Object.assign(document.createElement("span"), { className: "small", textContent: l.when }));
    return li;
  }));
}

// API 1.6.17: the "Reached Safe" trip replay, from the server, for 7 days
// after the arrival. Loaded only when the family taps the button.
let replayGot = null; // {replay, svg} or {error}
let replayFor = "";
let replayBusy = false;
function paintReplay(pass) {
  const box = $("replay");
  const open = !!pass && pass.state !== "off" && pass.replay === true;
  if (replayFor !== familyKey) { replayGot = null; replayFor = familyKey || ""; }
  box.hidden = !open && !(replayGot && replayGot.replay);
  if (box.hidden) return;
  $("replay-title").textContent = rw("title");
  const got = replayGot;
  const shown = !!(got && got.replay);
  $("replay-intro").textContent = replayBusy ? rw("loading") : got && got.error ? replayError(got.error) : rw("intro");
  const btn = $("replay-btn");
  btn.disabled = replayBusy;
  const look = replayButton(got, replayBusy);
  btn.hidden = look.hidden;
  btn.textContent = look.label;
  const fig = $("replay-fig");
  fig.hidden = !(shown && got.svg);
  if (!fig.hidden) {
    const img = $("replay-img");
    img.alt = rw("alt", { from: got.replay.from || "", to: got.replay.to || "" });
    if (img.dataset.src !== got.svg) { img.dataset.src = got.svg; img.src = svgDataUrl(got.svg); }
  }
  const lines = shown ? replayLines(got.replay) : [];
  $("replay-facts").hidden = !lines.length;
  $("replay-facts").replaceChildren(...lines.map((l) => Object.assign(document.createElement("li"), { textContent: l })));
  $("replay-note").hidden = !shown;
  $("replay-note").textContent = rw("note");
}
$("replay-btn").addEventListener("click", async () => {
  if (replayGot && replayGot.replay && replayGot.svg) {
    // Play again: a fresh image restarts the drawing.
    const img = $("replay-img");
    img.src = "";
    img.src = svgDataUrl(replayGot.svg);
    return;
  }
  if (!familyKey || replayBusy) return;
  const asked = familyKey;
  replayBusy = true;
  paintReplay(lastPass);
  const got = await readReplay(asked, language());
  replayBusy = false;
  if (asked !== familyKey) return;
  replayGot = got;
  paintReplay(lastPass);
});

// App 1.1.4 story item 3: "Book with {agency} again" after the arrival (no
// sign-in; the family link is the key; a hidden field catches robots).
let passReadAt = Date.now();
let againOpen = false;
function todayYmd() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function paintAgain(pass) {
  const ag = pass && pass.state !== "off" && pass.bookAgain;
  $("again").hidden = !ag;
  joinAgain();
  if (!ag) return;
  $("again-title").textContent = w114("againTitle");
  $("again-intro").textContent = w114("againIntro", { agency: ag.agency });
  $("again-btn").textContent = w114("againBtn", { agency: ag.agency });
  $("again-btn").hidden = againOpen;
  $("again-form").hidden = !againOpen;
  for (const [id, key] of [["ag-name-l", "fName"], ["ag-phone-l", "fPhone"], ["ag-from-l", "fFrom"], ["ag-to-l", "fTo"], ["ag-date-l", "fDate"], ["ag-pax-l", "fPax"], ["ag-send", "fSend"]]) $(id).textContent = w114(key);
  $("ag-date").min = todayYmd();
}
$("again-btn").addEventListener("click", () => { againOpen = true; paintAgain(lastPass); $("ag-name").focus(); });
$("again-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = { name: $("ag-name").value, phone: $("ag-phone").value, from: $("ag-from").value, to: $("ag-to").value, date: $("ag-date").value, pax: Number($("ag-pax").value), website: $("ag-website").value };
  const note = $("ag-note");
  const problem = enquiryProblem(f, todayYmd());
  note.hidden = false;
  if (problem) { note.textContent = problem; return; }
  $("ag-send").disabled = true;
  const res = await sendEnquiry(familyKey, f);
  $("ag-send").disabled = res === "sent";
  const agency = lastPass && lastPass.bookAgain ? lastPass.bookAgain.agency : "";
  note.textContent = res === "sent" ? w114("fSent", { agency }) : res === "busy" ? w114("fBusy") : res === "check" ? w114("fCheck") : w114("fFail");
});

async function refreshFamily() {
  if (!familyKey) return;
  const asked = familyKey;
  const got = await readPass(asked);
  if (asked !== familyKey) return;
  if (got) { lastPass = got; passReadAt = Date.now(); }
  paintFamily();
  if (passStopped()) clearInterval(familyTimer);
}

async function swReg(create) {
  if (!navigator.serviceWorker) return null;
  try {
    const have = await navigator.serviceWorker.getRegistration("./");
    if (have || !create) return have || null;
    await navigator.serviceWorker.register("./sw.js", { scope: "./" });
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

function startFamily(key) {
  clearInterval(familyTimer);
  familyKey = key || null;
  if (familyKey) { try { rememberFamilyKey(localStorage, familyKey); } catch {} }
  lastPass = null;
  alertsState = "";
  paintFamily();
  if (!familyKey) return;
  const read = refreshFamily();
  firstReads?.push(read);
  familyTimer = setInterval(() => { if (!document.hidden) refreshFamily(); }, PASS_EVERY_MS);
  // Alerts already on in this browser (from an earlier visit).
  swReg(false).then(async (reg) => {
    const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription().catch(() => null) : null;
    if (sub && alertsState === "") { alertsState = "on"; paintFamily(); }
  });
}

$("alerts-btn").addEventListener("click", async () => {
  const btn = $("alerts-btn");
  btn.disabled = true;
  if (alertsState === "on") {
    const reg = await swReg(false);
    if (reg) await alertsOff(familyKey, { reg });
    alertsState = "";
  } else {
    const reg = await swReg(true);
    alertsState = reg ? await alertsOn(familyKey, { reg, askPermission: () => Notification.requestPermission() }) : "fail";
    if (alertsState === "on") {
      // The alert opens this trip's page again (sw.js reads it from here).
      try { await (await caches.open("hushmile-alert-link")).put("/__hm-alert-link", new Response(location.href)); } catch {}
    }
  }
  btn.disabled = false;
  paintFamily();
});

$("night-btn").addEventListener("click", async () => {
  const btn = $("night-btn");
  btn.disabled = true;
  const night = await sendCheckin(familyKey);
  btn.disabled = false;
  $("night-note").hidden = !!night;
  $("night-note").textContent = night ? "" : w114("checkinFail");
  if (night && lastPass) lastPass = { ...lastPass, night };
  paintFamily();
});

// The passenger's drop-off page (#d<key>, from the drop_code WhatsApp
// message): only the code card, no journey to open or poll.
function startDropOnly(drop) {
  clearInterval(timer);
  for (const s of streams) s.close();
  streams = [];
  streamFor = "";
  current = null;
  currentKey = null;
  generation += 1;
  hideWitness();
  if (drop !== dropKey) startDrop(drop);
  if (location.hash.slice(1) !== `d${drop}`) history.replaceState(null, "", `#d${drop}`);
  $("sentence").textContent = t.webDropOnly();
}

function start(input) {
  const check = checkHash(input);
  if (check) { location.replace(`./check.html#${check}`); return; }
  // API 1.6.9: a duty slip to sign (#s<key>) or a client statement (#c<key>).
  const page = pageFor(input);
  if (page) { location.replace(page); return; }
  const { code: shown, key, drop, family, wa } = readInput(input);
  if (!shown && drop) return startDropOnly(drop);
  // A WhatsApp family link: the journey is sealed for the Hushmile app only.
  if (!shown && wa) {
    $("sentence").textContent = t.webWaOnlyApp();
    return;
  }
  if (bareCode(shown).length !== 8) {
    // Typed something that is not a whole code: say so instead of doing nothing.
    if (String(input || "").trim()) {
      $("enter").textContent = t.webBadCode();
      $("enter").hidden = false;
    }
    return;
  }
  if (shown !== current) {
    mapView?.reset();
    generation += 1;
    hideWitness();
  }
  current = shown;
  currentKey = key;
  $("code").value = shown;
  if (drop !== dropKey) startDrop(drop);
  if ((family || null) !== familyKey) startFamily(family);
  // Keep the link key (and a drop-off code key, and the family pass) in the address.
  const hash = (key ? `${shown}.${linkKeyText(key)}` : shown) + (drop ? `.d${drop}` : "") + (family ? `.f${family}` : "");
  if (location.hash.slice(1) !== hash) history.replaceState(null, "", `#${hash}`);
  appFirstHash = hash;
  paintAppFirst();
  $("enter").hidden = true;
  $("status").hidden = false;
  $("sentence").textContent = t.openingJourney();
  clearInterval(timer);
  const read = refresh(shown);
  firstReads?.push(read);
  // A hidden tab skips the poll; it reads at once when shown again.
  timer = setInterval(() => {
    if (!document.hidden) refresh(shown);
  }, 60000);
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && current) refresh(current);
});

// A push from the relay (server-sent events) as soon as the phone posts:
// the page reads the new update at once instead of waiting for the next
// minute's poll. The push only says "something new"; the update itself is
// still read, checked and decrypted by refresh(). Polling stays as the
// fallback when the stream is not available (older browser, blocked network).
let streams = [];
let streamFor = "";
let wakeTimer = null;
async function listen(code, key) {
  if (typeof EventSource !== "function") return;
  const topics = await wakeTopics(code, key).catch(() => []);
  const sig = `${code}|${topics.join(",")}`;
  if (current !== code || sig === streamFor) return;
  for (const s of streams) s.close();
  streams = [];
  streamFor = sig;
  for (const topic of topics) {
    try {
      const s = new EventSource(wakeUrl(topic));
      s.addEventListener("message", () => {
        clearTimeout(wakeTimer);
        wakeTimer = setTimeout(() => {
          if (current === code && !document.hidden) refresh(code);
        }, WAKE_DELAY_MS);
      });
      // On error the browser retries by itself; the minute's poll covers the gap.
      streams.push(s);
    } catch {
      // No stream: polling only.
    }
  }
}

$("form").addEventListener("submit", (event) => {
  event.preventDefault();
  start($("code").value);
});
$("lang").addEventListener("change", () => {
  const choice = $("lang").value;
  try {
    if (choice === "system") localStorage.removeItem("hushmile-lang");
    else localStorage.setItem("hushmile-lang", choice);
  } catch {}
  setLanguage(pickLanguage(choice === "system" ? null : choice, navigator.languages || [navigator.language]));
  paintPage();
  paintDrop();
  paintFamily();
  paintAppFirst();
  if (current) refresh(current);
  else if (dropKey && location.hash.slice(1) === `d${dropKey}`) $("sentence").textContent = t.webDropOnly();
  else if (!shownState) showEnter();
});

setLanguage(pickLanguage(readSaved(), navigator.languages || [navigator.language]));
paintPage();
$("band").textContent = t.webJourney();
showEnter();
start(location.hash.slice(1));
// The cards under the status wait for each other and show together, so the
// map does not jump down as each one arrives. Only when the page opens: a code
// typed later never hides the form under the person's finger.
if (firstReads.length) {
  document.body.classList.add("settling");
  document.body.classList.toggle("fam", !!familyKey);
  whenSettled(firstReads, () => document.body.classList.remove("settling", "fam"));
}
firstReads = null;
addEventListener("hashchange", () => start(location.hash.slice(1)));
