const { isValidCoordinates } = require("./validation");

const SHORT_LIFETIME_MS = 3 * 60 * 60 * 1000;
const EXTENDED_LIFETIME_MS = 24 * 60 * 60 * 1000;
const INACTIVE = new Set(["RESOLVED", "REJECTED", "ARCHIVED", "EXPIRED"]);

function millis(value) {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  if (value instanceof Date) return value.getTime();
  return 0;
}

function lifetimeMs(severity) {
  return ["CRITICAL", "HIGH"].includes(String(severity).toUpperCase()) ?
    EXTENDED_LIFETIME_MS : SHORT_LIFETIME_MS;
}

function expiryMillis(report) {
  return millis(report.expiresAt) || (millis(report.createdAt) + lifetimeMs(report.severity));
}

function isVisibleReport(report, now = Date.now()) {
  return !INACTIVE.has(report.status) && millis(report.createdAt) > 0 &&
    expiryMillis(report) > now && isValidCoordinates(report.latitude, report.longitude);
}

module.exports = { SHORT_LIFETIME_MS, EXTENDED_LIFETIME_MS, lifetimeMs,
  millis, expiryMillis, isVisibleReport };
