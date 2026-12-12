// Run with `npm test` (node:test + Node's built-in type stripping, no deps).
// 1.38: the web maps the api's canonical level to L{n} and nothing else.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TRUST_ORDER, trustLabel, trustOrdinal } from "./trust.ts";

test("same order as api services/trust_level.py LEVEL_ORDER", () => {
  assert.deepEqual(TRUST_ORDER, ["none", "registry", "email", "domain", "partial", "full", "live"]);
});

test("tetakta-like partial is L4 on every surface", () => {
  assert.equal(trustOrdinal("partial"), 4);
  assert.equal(trustLabel("partial"), "L4 partial · verified");
});

test("unknown, null and none are L0 unverified", () => {
  for (const l of [null, undefined, "", "none", "bogus"]) assert.equal(trustOrdinal(l), 0);
  assert.equal(trustLabel("none"), "L0 unverified");
  assert.equal(trustLabel(null), "L0 unverified");
  assert.equal(trustLabel("bogus"), "L0 unverified");
});
