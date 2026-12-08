// node --test test/ — the per-phone write key chain (app 1.1.3+138, API 1.6.1;
// the app's lib/write_key.dart, server/api/chain138.go). A point is kept only
// when signed by the key whose window holds its relay time.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { FALLBACK_RELAY, PRIMARY_RELAY, checkSigned, inKeyWindow, knownChainFor, latest, linkKeyForPub, resetReads, resetTrust, sealFor } from "../hushmile-viewer.js";

const CODE = "KC38-AB45";
const b64 = (b) => Buffer.from(b).toString("base64url");
const P = "A".repeat(86);

function key(first) {
  const seed = Buffer.from(Array.from({ length: 32 }, (_, i) => (first + i) & 0xff));
  const priv = crypto.createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]), format: "der", type: "pkcs8" });
  const pub = crypto.createPublicKey(priv).export({ format: "der", type: "spki" }).subarray(-32);
  return { pub, text: b64(pub), sign: (msg) => b64(crypto.sign(null, Buffer.from(msg), priv)) };
}

const linkSig = (prev, root, n, pub, from) => prev.sign(`hushmile-chain-v1\n${root}\n${n}\n${pub}\n${from}`);

// As the app writes: the root key alone, or the chain with Kn inside and the root outside.
function signed(kind, obj, root, chain = null) {
  const json = JSON.stringify(obj);
  const open = json.slice(0, -1);
  if (!chain) {
    const base = `${open},"_pk":"${root.text}","_sg":"${P}"}`;
    return `${base.slice(0, -88)}${root.sign(`hushmile-sig-v1\n${kind}\n${base}`)}"}`;
  }
  const ch = JSON.stringify(chain.links.map((l) => [l.n, l.pub, l.from, l.sig]));
  const head = `${open},"_kc":{"n":${chain.links.length},"ch":${ch},"pk":"${chain.key.text}","sg":"`;
  const tail = `"},"_pk":"${root.text}","_sg":"${P}"}`;
  const inner = chain.key.sign(`hushmile-sig-v1\n${kind}\n${head}${P}${tail}`);
  const base = `${head}${inner}${tail}`;
  return `${base.slice(0, -88)}${root.sign(`hushmile-sig-v1\n${kind}\n${base}`)}"}`;
}

function relays() {
  const state = { msgs: { [PRIMARY_RELAY]: [], [FALLBACK_RELAY]: [] }, n: 0 };
  state.add = async (relay, plain, link, time) => {
    state.n++;
    state.msgs[relay].push({ id: `m${state.n}`, event: "message", time, message: await sealFor(CODE, "spot", plain, link) });
  };
  state.fetcher = async (url) => {
    const u = new URL(url);
    const all = state.msgs[`${u.protocol}//${u.host}`];
    const since = u.searchParams.get("since");
    const at = all.findIndex((m) => m.id === since);
    const out = at >= 0 ? all.slice(at + 1) : all;
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => out.map((m) => JSON.stringify(m)).join("\n") };
  };
  return state;
}

test("the chain link signs like the server and the app (vector)", () => {
  const k0 = key(0), k1 = key(100);
  assert.equal(k0.text, "A6EHv_POEL4dcN0Y50vAmWfk1jCbpQ1fHdyGZBJVMbg");
  assert.equal(linkSig(k0, k0.text, 1, k1.text, 1700003600000), "8tJGuKGiUIjGHKDImFi24Fkuu3nJ5SgPimTjDsIHAnz4y6dUalImpJ5T7OpaI03-zXqIRImNjQM8mZFglHFnAQ");
});

test("handover: the new phone's points count, the old phone's after the handover do not", async () => {
  resetReads();
  resetTrust();
  const k0 = key(1), k1 = key(50), k2 = key(90);
  const link = await linkKeyForPub(k0.pub);
  const l1 = { n: 1, pub: k1.text, from: 200000, sig: linkSig(k0, k0.text, 1, k1.text, 200000) };
  const r = relays();
  await r.add(PRIMARY_RELAY, signed("spot", { km: 10 }, k0), link, 100);
  await r.add(PRIMARY_RELAY, signed("spot", { km: 20 }, k0, { key: k1, links: [l1] }), link, 250);
  // The old phone still has K0 and posts on ntfy.sh (our relay refuses it).
  await r.add(FALLBACK_RELAY, signed("spot", { km: 99 }, k0), link, 300);
  let got = await latest(CODE, "spot", "3h", r.fetcher, [PRIMARY_RELAY, FALLBACK_RELAY], link);
  assert.equal(got.km, 20);
  assert.equal(got._kc, undefined);
  assert.equal(knownChainFor(CODE).length, 1);
  // Handover reversed at 400 s: K2, signed by K1; K1's later points are dropped.
  const l2 = { n: 2, pub: k2.text, from: 400000, sig: linkSig(k1, k0.text, 2, k2.text, 400000) };
  await r.add(PRIMARY_RELAY, signed("spot", { km: 30 }, k0, { key: k2, links: [l1, l2] }), link, 450);
  await r.add(FALLBACK_RELAY, signed("spot", { km: 77 }, k0, { key: k1, links: [l1] }), link, 460);
  got = await latest(CODE, "spot", "3h", r.fetcher, [PRIMARY_RELAY, FALLBACK_RELAY], link);
  assert.equal(got.km, 30);
  assert.equal(knownChainFor(CODE).length, 2);
});

test("forged and reused links are broken; windows at the second", async () => {
  const k0 = key(1), k1 = key(50), kx = key(150);
  const forged = { n: 1, pub: kx.text, from: 200000, sig: linkSig(kx, k0.text, 1, kx.text, 200000) };
  assert.equal((await checkSigned("spot", signed("spot", { km: 1 }, k0, { key: kx, links: [forged] }))).state, "broken");
  const l1 = { n: 1, pub: k1.text, from: 200000, sig: linkSig(k0, k0.text, 1, k1.text, 200000) };
  const reused = { n: 2, pub: k0.text, from: 300000, sig: linkSig(k1, k0.text, 2, k0.text, 300000) };
  assert.equal((await checkSigned("spot", signed("spot", { km: 1 }, k0, { key: k0, links: [l1, reused] }))).state, "broken");
  const ok = signed("spot", { km: 5 }, k0, { key: k1, links: [l1] });
  assert.equal((await checkSigned("spot", ok)).state, "valid");
  assert.equal((await checkSigned("spot", ok.replace('"km":5', '"km":6'))).state, "broken");
  const chain = [l1];
  assert.equal(inKeyWindow(chain, 0, 199), true);
  assert.equal(inKeyWindow(chain, 0, 200), false);
  assert.equal(inKeyWindow(chain, 1, 199), false);
  assert.equal(inKeyWindow(chain, 1, 200), true);
});
