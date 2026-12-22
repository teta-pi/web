// Run with `npm test`. 3.29 (6.8 QA #9 + #10).
import { test } from "node:test";
import assert from "node:assert/strict";
import { isApiInvalidParam, isApiNotFound, okBody } from "./entityStatus.ts";
import { publicEntityAddress, publicEntityUrl } from "./publicUrl.ts";

test("the api's own 404 is missing (private entities answer the same, S-17)", () => {
  assert.equal(isApiNotFound({ status: 404, body: { detail: "Entity not found" } }, "Entity not found"), true);
  assert.equal(isApiNotFound({ status: 404, body: { detail: "Block not found" } }, "Block not found"), true);
});

test("a 404 from a wrong base or unmounted route is NOT treated as missing", () => {
  assert.equal(isApiNotFound({ status: 404, body: { detail: "Not Found" } }, "Entity not found"), false);
  assert.equal(isApiNotFound({ status: 404, body: null }, "Entity not found"), false);
  assert.equal(isApiNotFound({ status: 404, body: "<html>" }, "Entity not found"), false);
});

test("an api blip never becomes a 404", () => {
  assert.equal(isApiNotFound(null, "Entity not found"), false);
  for (const status of [500, 502, 503, 429, 403, 200]) {
    assert.equal(isApiNotFound({ status, body: { detail: "Entity not found" } }, "Entity not found"), false, String(status));
  }
});

test("FastAPI 422 on the block id path param counts as missing; other 422s don't", () => {
  const bad = { status: 422, body: { detail: [{ type: "uuid_parsing", loc: ["path", "block_id"], msg: "x" }] } };
  assert.equal(isApiInvalidParam(bad, "block_id"), true);
  assert.equal(isApiInvalidParam({ status: 422, body: { detail: [{ loc: ["query", "x"] }] } }, "block_id"), false);
  assert.equal(isApiInvalidParam({ status: 422, body: { detail: "nope" } }, "block_id"), false);
  assert.equal(isApiInvalidParam(null, "block_id"), false);
});

test("okBody only for a 2xx JSON object", () => {
  assert.deepEqual(okBody({ status: 200, body: { id: "a" } }), { id: "a" });
  assert.equal(okBody({ status: 404, body: { detail: "x" } }), null);
  assert.equal(okBody({ status: 200, body: null }), null);
  assert.equal(okBody(null), null);
});

test("public address is <app>/e/<slug>, not the landing domain", () => {
  assert.equal(publicEntityUrl("tetakta", "https://app.tetapi.dev"), "https://app.tetapi.dev/e/tetakta");
  assert.equal(publicEntityAddress("tetakta", "https://app.tetapi.dev/"), "app.tetapi.dev/e/tetakta");
  assert.equal(publicEntityAddress("tetakta", "http://localhost:3001"), "localhost:3001/e/tetakta");
});

test("default base is the app host", () => {
  assert.equal(publicEntityAddress("tetakta"), "app.tetapi.dev/e/tetakta");
});
