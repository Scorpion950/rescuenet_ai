import { test } from "node:test";
import assert from "node:assert/strict";
import { activeUntil, validPosition, isWithinKm } from "../src/utils/incidentVisibility.js";

const createdAt = { _seconds: 1800000000, _nanoseconds: 0 };

test("reads Firestore timestamps serialized in public API responses", () => {
  assert.equal(activeUntil({ severity: "HIGH", createdAt, expiresAt: { _seconds: 1800000300 } }), 1800000300000);
  assert.equal(activeUntil({ severity: "MEDIUM", createdAt }), 1800000000000 + 3 * 3600000);
  assert.equal(activeUntil({ severity: "CRITICAL", createdAt }), 1800000000000 + 24 * 3600000);
});

test("reads live Firestore client timestamp objects", () => {
  assert.equal(activeUntil({ severity: "LOW", createdAt: { toMillis: () => 1800000000000 } }),
    1800000000000 + 3 * 3600000);
});

test("invalid positions cannot become map pins", () => {
  assert.equal(validPosition({ latitude: null, longitude: 77 }), false);
  assert.equal(validPosition({ latitude: 91, longitude: 77 }), false);
  assert.equal(validPosition({ latitude: 18.5, longitude: 73.8 }), true);
});

test("stale nearby feeds cannot expose points outside the current 5 km radius", () => {
  const position = [18.52, 73.85];
  assert.equal(isWithinKm({ latitude: 18.521, longitude: 73.851 }, position), true);
  assert.equal(isWithinKm({ latitude: 19, longitude: 73.85 }, position), false);
  assert.equal(isWithinKm({ latitude: 18.521, longitude: 73.851 }, null), false);
});
