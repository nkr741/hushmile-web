// "Share verified trip" from the app: the server's link is
// watch.hushmile.com/verify.html#<proof> (server/api/desk112b.go). The proof
// stays behind the # and moves to check.html#p<proof>, which asks Hushmile
// whether it is genuine. Exported for test/verify_test.mjs.
export function proofTarget(hash) {
  const h = String(hash || "").replace(/^#/, "");
  return /^[A-Za-z0-9_-]{20,3000}\.[A-Za-z0-9_-]{86}$/.test(h) ? `check.html#p${h}` : "check.html";
}
if (typeof location !== "undefined" && typeof document !== "undefined") {
  const target = proofTarget(location.hash);
  const a = document.querySelector("a");
  if (a) a.href = target;
  location.replace(target);
}
