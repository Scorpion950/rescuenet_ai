const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeArea, matchesArea, parseBounds, isInsideBounds } =
  require("../utils/areaSearch");

test("area names handle punctuation, aliases, and district qualifiers", () => {
  assert.equal(normalizeArea(" Pune, Maharashtra "), "pune maharashtra");
  assert.equal(matchesArea("Chhatrapati Sambhajinagar, Maharashtra", "Sambhajinagar"), true);
  assert.equal(matchesArea("Aurangabad, Maharashtra", "sambhajinagar"), true);
  assert.equal(matchesArea("Bangalore Urban, Karnataka", "Bengaluru"), true);
  assert.equal(matchesArea("Pune, Maharashtra", "Mumbai"), false);
});

test("search boundaries safely match GPS reports without a stored city label", () => {
  const bounds = parseBounds([19.8, 20.2, 75.1, 75.6]);
  assert.deepEqual(bounds, [19.8, 20.2, 75.1, 75.6]);
  assert.equal(isInsideBounds({ latitude: 19.95, longitude: 75.35 }, bounds), true);
  assert.equal(isInsideBounds({ latitude: 18.52, longitude: 73.85 }, bounds), false);
  assert.equal(parseBounds([91, 92, 75, 76]), null);
  assert.equal(parseBounds([20, 19, 75, 76]), null);
});
