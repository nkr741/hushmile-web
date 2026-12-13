// Hushmile 1.1.4 windshield QR: watch.hushmile.com/v?t=<sticker>.<sig>.
// Moves the token behind the # of check.html (never sent to a web server
// again) and opens "Is this my cab?". Exported for test/story114_test.mjs.
export function stickerTarget(search) {
  const t = new URLSearchParams(String(search || "")).get("t") || "";
  return /^[A-Za-z0-9_-]{22}(\.[A-Za-z0-9_-]{16})?$/.test(t) ? `check.html#c${t}` : "check.html#badcab";
}
if (typeof location !== "undefined" && typeof document !== "undefined") {
  const target = stickerTarget(location.search);
  // The "Open it" link keeps the sticker too, in case the jump is blocked.
  const a = document.querySelector("a");
  if (a) a.href = target;
  location.replace(target);
}
