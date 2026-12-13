// App 1.1.5 (fleet item 12): after "Reached safely" and a 5-star rating, the
// rating page offers the agency's Google review link; lower ratings stay
// with the agency. The server decides the offer (ai116_review.go); the page
// checks the link again and shows it in the family's language.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { CHECK_LANGS, CHECK_STRINGS } from "../check-i18n.js";
import { fiveStars, reviewLinkOK, reviewOffer } from "../check.js";

test("only https links on Google's review hosts are offered", () => {
  for (const ok of ["https://g.page/r/CabcXYZ/review", "https://maps.app.goo.gl/AbCd1234", "https://search.google.com/local/writereview?placeid=ChIJ123", "https://www.google.com/maps/place/RR+Travels", "https://google.co.in/maps"]) {
    assert.ok(reviewLinkOK(ok), ok);
  }
  for (const bad of ["http://g.page/r/abc", "https://g.page/", "https://evil.example/maps", "https://google.com/search?q=x", "https://user@g.page/r/x", "https://g.page:8443/r/x", "javascript:alert(1)", "https://g.page.evil.example/r", "", null, "https://www.google.com/mapsx"]) {
    assert.equal(reviewLinkOK(bad), null, String(bad));
  }
});

test("the button needs 5 stars for the driver and the trip", () => {
  assert.equal(fiveStars({ driverStars: 5, tripStars: 5 }), true);
  assert.equal(fiveStars({ driverStars: 5, tripStars: 4 }), false);
  assert.equal(fiveStars({ driverStars: 4, tripStars: 5 }), false);
  assert.equal(fiveStars(null), false);
});

test("the server's answer: offer only with a good link", () => {
  assert.deepEqual(reviewOffer({ status: 200, body: { offer: true, link: "https://g.page/r/abc/review", agency: "RR Travels" } }), { link: "https://g.page/r/abc/review", agency: "RR Travels" });
  assert.equal(reviewOffer({ status: 200, body: { offer: false } }), null);
  assert.equal(reviewOffer({ status: 200, body: { offer: true, link: "https://evil.example/x" } }), null);
  assert.equal(reviewOffer({ status: 429, body: {} }), null);
  assert.equal(reviewOffer({ status: 0, body: {} }), null);
});

test("review words in every language, Google in each script", () => {
  for (const l of CHECK_LANGS) {
    const t = CHECK_STRINGS[l];
    assert.ok(t.rReviewButton.length > 0, l);
    assert.match(t.rReviewAsk({ agency: "RR Travels" }), /RR Travels/, l);
    assert.ok(!t.rReviewAsk({}).includes("undefined"), l);
  }
  assert.match(CHECK_STRINGS.te.rReviewButton, /గూగుల్/);
  assert.match(CHECK_STRINGS.hi.rReviewButton, /गूगल/);
});

test("the page asks the server only after a rating, and opens the link safely", () => {
  const src = readFileSync(new URL("../check.js", import.meta.url), "utf8");
  assert.match(src, /post\("\/rate\/review", \{ key: r\.key, device \}\)/);
  assert.match(src, /if \(!fiveStars\(v\.mine\)\) \{ review = null; return; \}/);
  assert.match(src, /rel: "noopener noreferrer"/);
});
