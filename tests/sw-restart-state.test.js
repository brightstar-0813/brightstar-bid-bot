import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = readFileSync(new URL("../background.js", import.meta.url), "utf8");

test("auto-resume paths keep the rate-limit count (resumed: true)", () => {
  const resumes = src.match(/runBatchLoop\([^)]*(?:\([^)]*\))?[^)]*\{ resumed: true \}\)/g) || [];
  assert.equal(resumes.length, 2);
  assert.match(src, /if \(!resumed\) \{\s*rateLimitHitsThisBatch = 0;/);
});

test("every rate-limit hit goes through noteRateLimitHit (persisted to storage.session)", () => {
  const raw = src.match(/rateLimitHitsThisBatch \+= 1/g) || [];
  assert.equal(raw.length, 1, "only inside noteRateLimitHit");
  assert.match(src, /function noteRateLimitHit\(\) \{[^}]*persistRateLimitState\(\);/);
});

test("empty catches report to the swallowed-error ring buffer", () => {
  assert.match(src, /installSwallowedErrorHook\(\);/);
  assert.doesNotMatch(src, /catch\s*\{\s*(?:\/\*[^*]*\*\/|\/\/[^\n]*)\s*\}/);
});
