const test = require("node:test");
const assert = require("node:assert/strict");
const { lifetimeMs, isVisibleReport } = require("../utils/incidentLifecycle");

const base = { latitude: 18.52, longitude: 73.85, status: "PENDING" };
const clock = Date.UTC(2026, 11, 1, 12);
test("minor reports disappear after 3 hours", () => {
  assert.equal(lifetimeMs("MEDIUM"), 3 * 3600000);
  assert.equal(isVisibleReport({ ...base, severity: "LOW", createdAt: new Date(clock - 4 * 3600000) }, clock), false);
});
test("HIGH and CRITICAL stay for 24 hours", () => {
  for (const severity of ["HIGH", "CRITICAL"]) {
    assert.equal(isVisibleReport({ ...base, severity, createdAt: new Date(clock - 4 * 3600000) }, clock), true);
    assert.equal(isVisibleReport({ ...base, severity, createdAt: new Date(clock - 25 * 3600000) }, clock), false);
  }
});
test("resolved or archived reports never appear", () => {
  assert.equal(isVisibleReport({ ...base, createdAt: new Date(clock - 1000), status: "RESOLVED" }, clock), false);
});
