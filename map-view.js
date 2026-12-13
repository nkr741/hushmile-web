// The journey map on the web page, in the Milestone look (Dec 2026): the road
// ahead in blue and the road behind in green (both with a casing), the road
// taken so far in green, km stones beside the road that turn green as the
// vehicle passes them, trail dots, start and end markers, and the last known
// place as a navy marker with a green halo, its heading arrow and accuracy. MapLibre GL is
// loaded only when a map is shown; without WebGL the Leaflet map is used.
import { mapConfig } from "./map-config.js";

const dark = () => globalThis.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;

function webgl() {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Metres to screen pixels on a 512 px tile map, as a zoom expression. */
export function haloRadius(metres, lat) {
  const base = 78271.517 * Math.cos((lat * Math.PI) / 180);
  return ["interpolate", ["exponential", 2], ["zoom"], 0, metres / base, 22, (metres * 4194304) / base];
}

// The vehicle glides to each new place over GLIDE_MS instead of jumping
// (app 1.8.2), and turns the short way round. A move over GLIDE_MAX_M (a long
// signal gap) or "reduce motion" jumps at once. Only the drawing moves: the
// age shown is still the real last update's.
export const GLIDE_MS = 1200;
export const GLIDE_MAX_M = 2000;

export function lerpPoint(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function lerpBearing(a, b, t) {
  const d = ((((b - a + 540) % 360) + 360) % 360) - 180;
  return (((a + d * t) % 360) + 360) % 360;
}

export const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/** Metres between two [lng, lat] points (haversine). */
export function metresApart(a, b) {
  const r = 6371000;
  const p1 = (a[1] * Math.PI) / 180, p2 = (b[1] * Math.PI) / 180;
  const dp = p2 - p1, dl = ((b[0] - a[0]) * Math.PI) / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function shouldGlide(from, to, reduced = false) {
  return !reduced && Array.isArray(from) && Array.isArray(to) && (from[0] !== to[0] || from[1] !== to[1]) && metresApart(from, to) <= GLIDE_MAX_M;
}

/** Where the vehicle marker is drawn: on the route when snapped, [lng, lat]. */
export function markerLngLat(last) {
  if (!last) return null;
  const at = Array.isArray(last.mark) ? last.mark : [last.lat, last.lng];
  return [at[1], at[0]];
}

/** The route's length in km, [[lat, lng], ...]. */
export function routeKm(route) {
  let m = 0;
  for (let i = 1; i < route.length; i++) m += metresApart([route[i - 1][1], route[i - 1][0]], [route[i][1], route[i][0]]);
  return m / 1000;
}

/** A round gap between stones that leaves at most [max] on the road. */
export function stoneStepKm(totalKm, max = 6) {
  for (const s of [1, 2, 5, 10, 20, 50, 100, 200, 500]) if (totalKm / s <= max) return s;
  return 500;
}

/**
 * Km stones along the route, as the app draws them: one every stoneStepKm,
 * none at the start or within half a step of the end. [{ km, lat, lng }].
 */
export function routeStones(route, max = 6) {
  if (route.length < 2) return [];
  const total = routeKm(route);
  if (total < 1.5) return [];
  const step = stoneStepKm(total, max);
  const out = [];
  let next = step;
  let walked = 0;
  for (let i = 1; i < route.length && next <= total - step / 2; i++) {
    const [aLat, aLng] = route[i - 1], [bLat, bLng] = route[i];
    const seg = metresApart([aLng, aLat], [bLng, bLat]) / 1000;
    while (seg > 0 && next <= walked + seg && next <= total - step / 2) {
      const f = (next - walked) / seg;
      out.push({ km: Math.round(next), lat: aLat + (bLat - aLat) * f, lng: aLng + (bLng - aLng) * f });
      next += step;
    }
    walked += seg;
  }
  return out;
}

/** Index of the route point nearest [at] ([lat, lng]), and its km from the start. */
export function nearestOnRoute(route, at) {
  if (!at || route.length < 2) return null;
  let best = Infinity, index = 0, km = 0, walked = 0;
  for (let i = 0; i < route.length; i++) {
    if (i > 0) walked += metresApart([route[i - 1][1], route[i - 1][0]], [route[i][1], route[i][0]]) / 1000;
    const d = metresApart([route[i][1], route[i][0]], [at[1], at[0]]);
    if (d < best) { best = d; index = i; km = walked; }
  }
  return { index, km };
}

/** GeoJSON for what the map draws (exported for tests). */
export function mapFeatures(data) {
  const line = (pts) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts.map(([lat, lng]) => [lng, lat]) } });
  const driven = [...data.trail.map(([lat, lng]) => [lat, lng]), ...(data.last ? [[data.last.lat, data.last.lng]] : [])];
  const near = nearestOnRoute(data.route, data.last ? [data.last.lat, data.last.lng] : null);
  const behind = near ? data.route.slice(0, near.index + 1) : [];
  const ahead = near ? data.route.slice(near.index) : data.route;
  return {
    route: { type: "FeatureCollection", features: data.route.length > 1 ? [line(data.route)] : [] },
    ahead: { type: "FeatureCollection", features: ahead.length > 1 ? [line(ahead)] : [] },
    behind: { type: "FeatureCollection", features: behind.length > 1 ? [line(behind)] : [] },
    driven: { type: "FeatureCollection", features: driven.length > 1 ? [line(driven)] : [] },
    dots: { type: "FeatureCollection", features: data.trail.map(([lat, lng], i) => ({ type: "Feature", properties: { age: (i + 1) / data.trail.length }, geometry: { type: "Point", coordinates: [lng, lat] } })) },
    halo: { type: "FeatureCollection", features: data.last && data.last.acc ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [data.last.lng, data.last.lat] } }] : [] },
  };
}

/** All points to fit, as [lng, lat] bounds or null. */
export function boundsOf(data) {
  const pts = [...data.route, ...data.trail, ...(data.last ? [[data.last.lat, data.last.lng]] : [])];
  if (!pts.length) return null;
  let s = 90, n = -90, w = 180, e = -180;
  for (const [lat, lng] of pts) {
    s = Math.min(s, lat); n = Math.max(n, lat); w = Math.min(w, lng); e = Math.max(e, lng);
  }
  return [[w, s], [e, n]];
}

function pin(kind, colors) {
  const el = document.createElement("div");
  el.className = `hm-pin hm-${kind}`;
  el.setAttribute("aria-hidden", "true");
  if (kind === "end") el.innerHTML = `<svg width="30" height="38" viewBox="0 0 30 38"><path d="M15 37C15 37 2 22 2 14a13 13 0 0 1 26 0c0 8-13 23-13 23z" fill="${colors.end}" stroke="#fff" stroke-width="2"/><circle cx="15" cy="14" r="5" fill="#fff"/></svg>`;
  return el;
}

/** A km stone: a rounded top, green when passed and blue when ahead. */
export function stoneSvg(km, passed, colors, isDark = false) {
  const cap = passed ? (isDark ? colors.drivenDark : colors.driven) : isDark ? colors.routeDark : colors.route;
  const body = isDark ? "#1a3049" : "#ffffff";
  const edge = isDark ? "#263f5c" : "#d3dce7";
  const ink = isDark ? "#f1f5f9" : "#10243a";
  const size = km >= 100 ? 7.5 : 9;
  return `<svg width="22" height="27" viewBox="0 0 22 27"><path d="M0.5 24V11a10.5 10.5 0 0 1 21 0v13a2.5 2.5 0 0 1-2.5 2.5H3A2.5 2.5 0 0 1 .5 24z" fill="${body}" stroke="${edge}"/><path d="M0.5 11a10.5 10.5 0 0 1 21 0z" fill="${cap}"/><text x="11" y="22" text-anchor="middle" font-size="${size}" font-weight="800" font-family="Inter, system-ui, sans-serif" fill="${ink}">${Number(km)}</text></svg>`;
}

function stone(km, passed, colors, isDark) {
  const el = document.createElement("div");
  el.className = "hm-stone";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = stoneSvg(km, passed, colors, isDark);
  return el;
}

function vehicle() {
  const el = document.createElement("div");
  el.className = "hm-vehicle";
  el.innerHTML = `<svg width="20" height="20" viewBox="0 0 20 20" class="hm-arrow"><path d="M10 2 16 17 10 13.5 4 17z" fill="#fff"/></svg>`;
  return el;
}

/**
 * Creates the map in [el]. Returns { draw(data, label), fit() } or null when
 * no engine could start. [onFallback] is told when Leaflet is used.
 */
export async function createMap(el, { leaflet } = {}) {
  if (mapConfig.engine === "maplibre" && webgl()) {
    try {
      if (!document.querySelector("link[data-maplibre]")) {
        const css = document.createElement("link");
        css.rel = "stylesheet";
        css.href = new URL("./vendor/maplibre-gl.css", import.meta.url).href;
        css.dataset.maplibre = "1";
        document.head.append(css);
      }
      const gl = await import("./vendor/maplibre-gl.mjs");
      return maplibreMap(gl, el);
    } catch {
      // Fall through to Leaflet.
    }
  }
  return leaflet ? leaflet(el) : null;
}

function maplibreMap(gl, el) {
  const colors = mapConfig.colors;
  gl.setWorkerUrl(new URL("./vendor/maplibre-gl-worker.mjs", import.meta.url).href);
  const isDark = dark();
  const map = new gl.Map({
    container: el,
    style: isDark ? mapConfig.styles.dark : mapConfig.styles.light,
    center: [78.4867, 17.385],
    zoom: 10,
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
    cooperativeGestures: false,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new gl.NavigationControl({ showCompass: false }), "top-right");
  let fitted = false;
  let current = null;
  const markers = { start: null, end: null, vehicle: null };
  let stones = [];
  let gliding = 0;
  const ready = new Promise((resolve) => map.on("load", resolve));

  function fit() {
    const b = current && boundsOf(current);
    if (!b) return;
    const pad = { top: 56, bottom: 64, left: 48, right: 64 };
    if (b[0][0] === b[1][0] && b[0][1] === b[1][1]) map.jumpTo({ center: b[0], zoom: 14 });
    else map.fitBounds(b, { padding: pad, maxZoom: 15, duration: fitted ? 400 : 0 });
  }

  // A "show the whole route" button under the zoom buttons.
  class FitControl {
    onAdd() {
      const box = document.createElement("div");
      box.className = "maplibregl-ctrl maplibregl-ctrl-group";
      const b = document.createElement("button");
      b.type = "button";
      b.className = "hm-fit";
      b.id = "map-fit";
      b.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 15H3v4a2 2 0 0 0 2 2h4v-2H5zM5 5h4V3H5a2 2 0 0 0-2 2v4h2zm14-2h-4v2h4v4h2V5a2 2 0 0 0-2-2zm0 16h-4v2h4a2 2 0 0 0 2-2v-4h-2zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/></svg>`;
      b.addEventListener("click", fit);
      box.append(b);
      return box;
    }
    onRemove() {}
  }
  map.addControl(new FitControl(), "top-right");

  ready.then(() => {
    // Latin labels only (see map-config.js).
    for (const layer of map.getStyle().layers) {
      // Place and road names only; road numbers in shields stay as they are.
      if (layer.type === "symbol" && layer.layout && /"name/.test(JSON.stringify(layer.layout["text-field"] ?? "")) && !/shield/.test(layer.id)) {
        try {
          map.setLayoutProperty(layer.id, "text-field", mapConfig.labels);
        } catch {}
      }
    }
    // Milestone tint: the app's pale blue-grey ground, soft water and parks.
    const tint = isDark
      ? { background: "#0d1b2b", water: "#0f2e4d", park: "#10301f" }
      : { background: "#eef2f7", water: "#d3e5f8", park: "#dcefe5" };
    for (const layer of map.getStyle().layers) {
      try {
        if (layer.type === "background") map.setPaintProperty(layer.id, "background-color", tint.background);
        else if (layer.type === "fill" && /^water/.test(layer.id)) map.setPaintProperty(layer.id, "fill-color", tint.water);
        else if (layer.type === "fill" && /park|wood|grass/.test(layer.id)) map.setPaintProperty(layer.id, "fill-color", tint.park);
      } catch {}
    }
    const casing = isDark ? "#0a1828" : "#ffffff";
    for (const id of ["route", "ahead", "behind", "driven", "dots", "halo"]) map.addSource(id, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: "halo", type: "circle", source: "halo", paint: { "circle-color": colors.driven, "circle-opacity": 0.14, "circle-stroke-color": colors.driven, "circle-stroke-opacity": 0.4, "circle-stroke-width": 1, "circle-radius": 0 } });
    map.addLayer({ id: "route-casing", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": casing, "line-width": 9 } });
    map.addLayer({ id: "route", type: "line", source: "ahead", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": isDark ? colors.routeDark : colors.route, "line-width": 5 } });
    map.addLayer({ id: "behind", type: "line", source: "behind", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": isDark ? colors.drivenDark : colors.driven, "line-width": 5, "line-opacity": 0.55 } });
    map.addLayer({ id: "driven-casing", type: "line", source: "driven", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": casing, "line-width": 9 } });
    map.addLayer({ id: "driven", type: "line", source: "driven", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": isDark ? colors.drivenDark : colors.driven, "line-width": 5 } });
    map.addLayer({ id: "dots", type: "circle", source: "dots", paint: { "circle-radius": 4, "circle-color": isDark ? colors.drivenDark : colors.driven, "circle-opacity": ["+", 0.4, ["*", 0.55, ["get", "age"]]], "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
  });

  async function draw(data, label) {
    current = data;
    await ready;
    const f = mapFeatures(data);
    for (const id of Object.keys(f)) map.getSource(id).setData(f[id]);
    if (data.last && data.last.acc) map.setPaintProperty("halo", "circle-radius", haloRadius(data.last.acc, data.last.lat));
    const stale = data.last && data.last.at != null && Date.now() - data.last.at > 15 * 60000;
    if (data.last) map.setPaintProperty("halo", "circle-color", stale ? colors.stale : colors.driven);
    const place = (key, el, lngLat, opts = {}) => {
      if (!lngLat) {
        markers[key]?.remove();
        markers[key] = null;
        return null;
      }
      if (!markers[key]) markers[key] = new gl.Marker({ element: el(), ...opts }).setLngLat(lngLat).addTo(map);
      else markers[key].setLngLat(lngLat);
      return markers[key];
    };
    const first = data.route.length > 1 ? data.route[0] : null;
    const lastR = data.route.length > 1 ? data.route[data.route.length - 1] : null;
    // Km stones: redrawn when the route or the passed count changes.
    const near = nearestOnRoute(data.route, data.last ? [data.last.lat, data.last.lng] : null);
    const want = routeStones(data.route).map((s) => ({ ...s, passed: Boolean(near && near.km >= s.km) }));
    const key = (list) => list.map((s) => `${s.km}:${s.lat.toFixed(5)}:${s.lng.toFixed(5)}:${s.passed}`).join("|");
    if (key(want) !== key(stones.map((m) => m.info))) {
      for (const m of stones) m.marker.remove();
      stones = want.map((info) => ({ info, marker: new gl.Marker({ element: stone(info.km, info.passed, colors, isDark), anchor: "bottom" }).setLngLat([info.lng, info.lat]).addTo(map) }));
    }
    place("start", () => pin("start", colors), first && [first[1], first[0]]);
    place("end", () => pin("end", colors), lastR && [lastR[1], lastR[0]], { anchor: "bottom" });
    const target = markerLngLat(data.last);
    const before = markers.vehicle ? markers.vehicle.getLngLat().toArray() : null;
    const turnFrom = markers.vehicle ? markers.vehicle.getRotation() : 0;
    const v = place("vehicle", vehicle, before && target ? before : target, { rotationAlignment: "map" });
    if (v) {
      const el = v.getElement();
      el.classList.toggle("stale", Boolean(stale));
      el.classList.toggle("no-heading", stale || typeof data.last.hdg !== "number");
      const turnTo = !stale && typeof data.last.hdg === "number" ? data.last.hdg : 0;
      cancelAnimationFrame(gliding);
      const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (shouldGlide(before, target, reduced)) {
        const t0 = performance.now();
        const step = (now) => {
          const k = ease((now - t0) / GLIDE_MS);
          v.setLngLat(lerpPoint(before, target, k));
          v.setRotation(lerpBearing(turnFrom, turnTo, k));
          if (k < 1) gliding = requestAnimationFrame(step);
        };
        gliding = requestAnimationFrame(step);
      } else {
        v.setLngLat(target);
        v.setRotation(turnTo);
      }
      el.title = label || "";
      el.setAttribute("aria-label", label || "");
    }
    if (!fitted) {
      fit();
      fitted = true;
    }
  }

  return { draw, fit, reset: () => (fitted = false), engine: "maplibre" };
}
