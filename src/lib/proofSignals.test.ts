// Run with `npm test` (node:test + Node's built-in type stripping, no deps).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  countSignals, blockMarksFor, safeOtsUrl, otsUrlsByMediaId, mediaIdsByStorageUrl, shortHash,
} from "./proofSignals.ts";

const API = "https://api.tetapi.dev";

// Shape of tetakta's live profile on 2026-12-12: 4 blocks, 7 media, all 7
// anchored, 2 device-signed (both in the "Pi CAM Captures" block).
const tetakta = [
  { media: [{ bitcoin_confirmed: true, device_signature_verified: false }] },
  { media: [] },
  { media: [{ bitcoin_confirmed: true, device_signature_verified: false }] },
  {
    media: [
      { bitcoin_confirmed: true, device_signature_verified: false },
      { bitcoin_confirmed: true, device_signature_verified: false },
      { bitcoin_confirmed: true, device_signature_verified: false },
      { bitcoin_confirmed: true, device_signature_verified: true },
      { bitcoin_confirmed: true, device_signature_verified: true },
    ],
  },
];

test("countSignals: one consistent set of numbers for tetakta", () => {
  assert.deepEqual(countSignals(tetakta), {
    blocks: 4, media: 7, deviceSigned: 2, anchored: 7, deviceSignedBlocks: 1, anchoredBlocks: 3,
  });
});

test("countSignals: missing device field counts as unsigned (older api)", () => {
  const c = countSignals([{ media: [{ bitcoin_confirmed: false }] }]);
  assert.equal(c.deviceSigned, 0);
  assert.equal(c.anchored, 0);
});

test("countSignals: c2pa_verified is ignored entirely", () => {
  const c = countSignals([{ media: [{ bitcoin_confirmed: false, c2pa_verified: true } as never] }]);
  assert.equal(c.deviceSigned, 0);
});

test("blockMarksFor", () => {
  assert.deepEqual(blockMarksFor(tetakta[3]), ["device", "btc"]);
  assert.deepEqual(blockMarksFor(tetakta[0]), ["btc"]);
  assert.deepEqual(blockMarksFor(tetakta[1]), []);
});

test("safeOtsUrl accepts only the api host's proof.ots over https", () => {
  const good = `${API}/api/v1/media/ec3f627d-a865-4887-bba8-d50691d5a238/proof.ots`;
  assert.equal(safeOtsUrl(good, API), good);
  assert.equal(safeOtsUrl("javascript:alert(1)", API), null);
  assert.equal(safeOtsUrl("https://teta-pi.io/proofs/x.ots", API), null); // the old dead link
  assert.equal(safeOtsUrl("https://tetapi.dev/proofs/x.ots", API), null);
  assert.equal(safeOtsUrl(`http://api.tetapi.dev/api/v1/media/x/proof.ots`, API), null);
  assert.equal(safeOtsUrl(`${API}/api/v1/media/x/other`, API), null);
  assert.equal(safeOtsUrl(null, API), null);
  assert.equal(safeOtsUrl(42, API), null);
  // local dev: http allowed only when the api base itself is http
  assert.equal(
    safeOtsUrl("http://localhost:8000/api/v1/media/x/proof.ots", "http://localhost:8000"),
    "http://localhost:8000/api/v1/media/x/proof.ots",
  );
});

test("otsUrlsByMediaId keeps only safe links", () => {
  const map = otsUrlsByMediaId(
    {
      bitcoin_proofs: [
        { media_id: "a", ots_proof_url: `${API}/api/v1/media/a/proof.ots` },
        { media_id: "b", ots_proof_url: "https://teta-pi.io/proofs/b.ots" },
        { media_id: "c", ots_proof_url: null },
        { media_id: 5, ots_proof_url: `${API}/api/v1/media/5/proof.ots` },
      ],
    },
    API,
  );
  assert.deepEqual(map, { a: `${API}/api/v1/media/a/proof.ots` });
  assert.deepEqual(otsUrlsByMediaId(null, API), {});
});

test("mediaIdsByStorageUrl", () => {
  assert.deepEqual(
    mediaIdsByStorageUrl([{ media: [{ id: "x", storage_url: "/media/local/1/capture.jpg" }, { id: 3, storage_url: "y" }] }, {}]),
    { "/media/local/1/capture.jpg": "x" },
  );
});

test("shortHash", () => {
  assert.equal(
    shortHash("sha256:f8b20a6296405ce47407d453f146a27ac1c07419438a429ea127eaea82c19b04"),
    "sha256:f8b20a6296…c19b04",
  );
  assert.equal(shortHash(null), "no hash");
});
