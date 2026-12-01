// Place names are inconsistent across crowd reports and reverse geocoders.
// Normalize them for a forgiving city/district search without exposing reports.
const normalizeArea = (text) => String(text || "").normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("en-IN")
  .replace(/[^a-z0-9]+/g, " ").trim();

const ALIASES = [
  ["sambhajinagar", "aurangabad"],
  ["bengaluru", "bangalore"],
  ["mumbai", "bombay"],
  ["pune", "poona"],
  ["prayagraj", "allahabad"],
];

function matchesArea(location, query) {
  const place = " " + normalizeArea(location) + " ";
  const needle = normalizeArea(query);
  if (!needle) return false;
  const terms = [needle];
  for (const pair of ALIASES) {
    if (pair.includes(needle)) terms.push(...pair);
  }
  return terms.some((name) => place.includes(" " + name + " "));
}

function parseBounds(value) {
  if (!Array.isArray(value) || value.length !== 4) return null;
  const bounds = value.map(Number);
  if (bounds.some((n) => !Number.isFinite(n)) ||
    bounds[0] < -90 || bounds[1] > 90 || bounds[2] < -180 || bounds[3] > 180 ||
    bounds[0] > bounds[1] || bounds[2] > bounds[3]) return null;
  return bounds;
}

function isInsideBounds(report, bounds) {
  if (!bounds) return false;
  const lat = Number(report.latitude);
  const lon = Number(report.longitude);
  return Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= bounds[0] && lat <= bounds[1] && lon >= bounds[2] && lon <= bounds[3];
}

module.exports = { normalizeArea, matchesArea, parseBounds, isInsideBounds };
