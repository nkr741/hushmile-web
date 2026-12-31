import test from "node:test";
import assert from "node:assert/strict";
import { speedNow, locSourceLine, setLanguage, viewState, mapData } from "../hushmile-viewer.js";

test("network points hide speed and show approximate label in all 5 languages", () => {
  const now = 1_770_000_000_000;
  const spot = {
    km: 12,
    lat: 17.44,
    lng: 78.35,
    updatedAt: now - 10_000,
    moving: true,
    kmh: 64,
    movingAt: now - 10_000,
    src: "network",
    acc: 412,
  };
  assert.equal(speedNow(spot, now), null, "network point must never show speed");

  const expected = {
    en: "Approximate, via mobile network (about 400 m)",
    te: "అంచనా స్థానం, మొబైల్ నెట్‌వర్క్ ద్వారా (సుమారు 400 మీ)",
    hi: "अनुमानित स्थान, मोबाइल नेटवर्क से (लगभग 400 मी)",
    ta: "தோராயமான இடம், மொபைல் நெட்வொர்க் மூலம் (சுமார் 400 மீ)",
    kn: "ಅಂದಾಜು ಸ್ಥಳ, ಮೊಬೈಲ್ ನೆಟ್‌ವರ್ಕ್ ಮೂಲಕ (ಸುಮಾರು 400 ಮೀ)",
  };
  for (const [lang, want] of Object.entries(expected)) {
    setLanguage(lang);
    assert.equal(locSourceLine(spot), want, `mismatch for ${lang}`);
    const st = viewState({ trip: { name: "Ravi", from: "Hyd", to: "Vja", totalKm: 270, speedKmh: 60, points: [] }, spot, now });
    assert.equal(st.speed, null);
    assert.equal(st.locSource, want);
    assert.equal(st.locSrc, "network");
  }
  setLanguage("en");
});

test("gps points show speed and no approximate label, mapData passes src and acc", () => {
  setLanguage("en");
  const now = 1_770_000_000_000;
  const gpsSpot = {
    km: 12,
    lat: 17.44,
    lng: 78.35,
    updatedAt: now - 10_000,
    moving: true,
    kmh: 58,
    movingAt: now - 10_000,
    src: "gps",
    acc: 12,
  };
  assert.equal(speedNow(gpsSpot, now), 58);
  assert.equal(locSourceLine(gpsSpot), null);
  const md = mapData({ points: [] }, gpsSpot);
  assert.equal(md.last.src, "gps");
  assert.equal(md.last.acc, 12);

  const netSpot = { ...gpsSpot, src: "network", acc: 850 };
  const mdNet = mapData({ points: [] }, netSpot);
  assert.equal(mdNet.last.src, "network");
  assert.equal(mdNet.last.acc, 850);
});
