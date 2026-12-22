// Run with `npm test`. 3.29 (6.8 QA #11).
import { test } from "node:test";
import assert from "node:assert/strict";
import { evidenceCountsText, parsePublicStats } from "./publicStats.ts";

test("a clean api answer parses", () => {
  assert.deepEqual(parsePublicStats({ entities: 7, blocks: 12, media_anchored: 9 }), { entities: 7, blocks: 12, media_anchored: 9 });
});

test("anything else hides the counters (null), never a dash", () => {
  for (const bad of [null, undefined, "x", {}, { entities: 1, blocks: 2 }, { entities: -1, blocks: 0, media_anchored: 0 },
    { entities: 1.5, blocks: 0, media_anchored: 0 }, { entities: "7", blocks: 1, media_anchored: 1 }]) {
    assert.equal(parsePublicStats(bad), null, JSON.stringify(bad));
  }
});

test("text with singular and plural forms", () => {
  assert.equal(evidenceCountsText({ entities: 7, blocks: 12, media_anchored: 9 }), "7 entities · 12 blocks · 9 files anchored");
  assert.equal(evidenceCountsText({ entities: 1, blocks: 1, media_anchored: 1 }), "1 entity · 1 block · 1 file anchored");
  assert.equal(evidenceCountsText({ entities: 0, blocks: 1200, media_anchored: 0 }), "0 entities · 1,200 blocks · 0 files anchored");
});
