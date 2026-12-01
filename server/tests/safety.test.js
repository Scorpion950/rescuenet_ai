const test = require("node:test");
const assert = require("node:assert/strict");
const { SAFETY_LIFETIME_MS, SAFETY_RADIUS_KM, coarsePosition, isActiveSafety,
  safetyProjection, movedEnough } = require("../utils/safety");

function alert(now = Date.now()) {
  return { status: "ACTIVE", category: "FOLLOWED", latitude: 18.5206,
    longitude: 73.8567, accuracyMeters: 14, expiresAtMillis: now + SAFETY_LIFETIME_MS,
    createdAt: { toMillis: () => now }, lastUpdatedAt: { toMillis: () => now },
    expiresAt: { toMillis: () => now + SAFETY_LIFETIME_MS }, createdBy: "caller" };
}

test("personal safety expires after 15 minutes and stays within 1 km", () => {
  const now = Date.now();
  assert.equal(SAFETY_LIFETIME_MS, 15 * 60 * 1000);
  assert.equal(SAFETY_RADIUS_KM, 1);
  assert.equal(isActiveSafety(alert(now), now + SAFETY_LIFETIME_MS - 1), true);
  assert.equal(isActiveSafety(alert(now), now + SAFETY_LIFETIME_MS), false);
  assert.equal(isActiveSafety({ ...alert(now), status: "CANCELLED" }, now), false);
});

test("community projection hides category, identity and precise GPS", () => {
  const precise = alert();
  const nearby = safetyProjection("s_test", precise);
  const owner = safetyProjection("s_test", precise, { owner: true });
  const admin = safetyProjection("s_test", precise, { admin: true });
  assert.equal(nearby.exactLocation, false);
  assert.equal(nearby.category, undefined);
  assert.equal(nearby.createdBy, undefined);
  assert.equal(nearby.accuracyMeters, 250);
  assert.deepEqual([nearby.latitude, nearby.longitude], [coarsePosition(18.5206, 73.8567).latitude,
    coarsePosition(18.5206, 73.8567).longitude]);
  assert.equal(owner.latitude, precise.latitude);
  assert.equal(owner.createdBy, undefined);
  assert.equal(admin.createdBy, "caller");
});

test("movement threshold suppresses jitter and updates after real movement", () => {
  assert.equal(movedEnough({ latitude: 18.5206, longitude: 73.8567 },
    { latitude: 18.52065, longitude: 73.85675 }), false);
  assert.equal(movedEnough({ latitude: 18.5206, longitude: 73.8567 },
    { latitude: 18.5236, longitude: 73.8607 }), true);
});
