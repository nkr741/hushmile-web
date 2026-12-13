// The company page and the company travel page (app 1.1.5) link to each other,
// and the pages the server links to exist on this site.
import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { moneyLink, seesMoney, MONEY_PAGE, liveLink, disputesLink, seesLive, seesDisputes, LIVE_PAGE, DISPUTES_PAGE } from "../company116.js";
import { companyPageLink } from "../company-money.js";
import { WORDS114 } from "../words114.js";
import { CM_LANGS, CM_STRINGS } from "../company-money-i18n.js";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const KEY = "0123456789abcdef0123456789abcdef";

test("company page → company travel page keeps the company link's key, and only a valid one", () => {
  assert.equal(MONEY_PAGE, "./company-money.html");
  assert.equal(moneyLink(KEY), `./company-money.html#m${KEY}`);
  assert.equal(moneyLink(null), "./company-money.html");
  assert.equal(moneyLink("x\"><script>"), "./company-money.html");
  assert.equal(moneyLink(KEY.toUpperCase()), "./company-money.html");
});

test("the link shows only when the role sees something on the company travel page", () => {
  assert.equal(seesMoney(() => false), false);
  for (const what of ["invoices", "pos", "report", "trips"]) assert.equal(seesMoney((w) => w === what), true, what);
  assert.equal(seesMoney((w) => w === "incidents" || w === "tds"), false);
});

test("company travel page → company page, with the key for the company link", () => {
  assert.equal(companyPageLink({ key: KEY }), `./company.html#m${KEY}`);
  assert.equal(companyPageLink({ session: KEY }), "./company.html");
  assert.equal(companyPageLink(null), "./company.html");
});

test("both links are on the pages and worded in all five languages", () => {
  assert.match(read("company.html"), /<a id="money-link" href="\.\/company-money\.html">/);
  assert.match(read("company-money.html"), /<a id="company-page" href="\.\/company\.html">/);
  for (const lang of ["en", "hi", "te", "ta", "kn"]) assert.ok(WORDS114[lang].coMoneyLink, lang);
  for (const lang of CM_LANGS) assert.ok(CM_STRINGS[lang].companyPage, lang);
  assert.equal(CM_STRINGS.en.companyPage, WORDS114.en.coTitle);
});

test("both pages keep the sign-in in the same tab store, so no second sign-in", () => {
  assert.match(read("company116.js"), /SESSION_STORE = "hushmile-company-session"/);
  assert.match(read("company-money.js"), /SESSION_STORE = "hushmile-company-session"/);
});

test("every page the server links to is on the site", () => {
  for (const page of ["cab.html", "cab.js", "cab-i18n.js", "company-money.html", "company-money.js", "company-money-i18n.js", "company.html", "check.html"]) {
    assert.ok(existsSync(new URL(`../${page}`, import.meta.url)), page);
  }
  for (const page of ["cab.html", "company-money.html"]) {
    const html = read(page);
    assert.doesNotMatch(html, /favicon\.png/, `${page} points at an icon the site does not have`);
    for (const m of html.matchAll(/(?:src|href)="\.\/([^"#?]+)"/g)) assert.ok(existsSync(new URL(`../${m[1]}`, import.meta.url)), `${page} → ${m[1]}`);
  }
});

test("the company page links the security desk and the questions on charges page", () => {
  assert.equal(LIVE_PAGE, "./company-live.html");
  assert.equal(DISPUTES_PAGE, "./company-disputes.html");
  assert.equal(liveLink(KEY), `./company-live.html#m${KEY}`);
  assert.equal(disputesLink(KEY), `./company-disputes.html#m${KEY}`);
  assert.equal(liveLink("x\"><script>"), "./company-live.html");
  assert.equal(disputesLink(null), "./company-disputes.html");
  assert.equal(seesLive((w) => w === "live"), true);
  assert.equal(seesLive((w) => w === "invoices"), false);
  assert.equal(seesDisputes((w) => w === "slips"), true);
  assert.equal(seesDisputes((w) => w === "invoices"), true);
  assert.equal(seesDisputes((w) => w === "live"), false);
  const html = read("company.html");
  assert.match(html, /<a id="live-link" href="\.\/company-live\.html">/);
  assert.match(html, /<a id="disputes-link" href="\.\/company-disputes\.html">/);
});
