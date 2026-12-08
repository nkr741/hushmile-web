// Hushmile 1.1.3: the passenger links this browser holds (from #d drop-off
// pages), so "Is this my cab?" (check.html#c...) can match the vehicle. Only
// the drop keys, newest first, at most 5; nothing about the journey.
export const PASS_KEYS = "hushmile-pass-keys";
export const PASS_KEYS_MAX = 5;
const shape = /^[0-9a-f]{32}$/;

export function readKeys(store) {
  try {
    const v = JSON.parse(store.getItem(PASS_KEYS) || "[]");
    return Array.isArray(v) ? v.filter((k) => shape.test(k)).slice(0, PASS_KEYS_MAX) : [];
  } catch { return []; }
}

export function rememberKey(store, key) {
  if (!shape.test(String(key || ""))) return readKeys(store);
  const list = [key, ...readKeys(store).filter((k) => k !== key)].slice(0, PASS_KEYS_MAX);
  try { store.setItem(PASS_KEYS, JSON.stringify(list)); } catch {}
  return list;
}

/** Hashes that open check.html instead of the journey page. */
export function checkHash(hash) {
  const h = String(hash || "").replace(/^#/, "");
  return /^(i[A-Za-z0-9_-]{22}|c[A-Za-z0-9_-]{22}|k[0-9a-f]{32}\.[A-Za-z0-9_-]{22}|q[A-Za-z0-9_-]{24}|r[0-9a-f]{32})$/.test(h) ? h : "";
}
