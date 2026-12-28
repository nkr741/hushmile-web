import test from "node:test";
import assert from "node:assert/strict";
import { invitation } from "../agency.mjs";

test("agency invitation accepts a single public referral code", () => {
  const code = "abcdef01".repeat(4);
  assert.equal(invitation("#" + code), code);
  for (const hash of ["", "#ABCD-EFGH", "#<script>", "#" + code + ".key", "#" + code + "&pin=1234"]) {
    assert.equal(invitation(hash), "");
  }
});
