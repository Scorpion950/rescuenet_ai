const calculateDistance = require("./distanceCalculator");
const { isValidCoordinates } = require("./validation");

const SAFETY_LIFETIME_MS = 15 * 60 * 1000;
const SAFETY_RADIUS_KM = 1;
const CATEGORY_DEPARTMENTS = Object.freeze({
  FOLLOWED: "Police",
  THREAT: "Police",
  MEDICAL: "Ambulance",
  EMOTIONAL: "Ambulance",
  OTHER: null,
});

function isActiveSafety(alert, now = Date.now()) {
  const expires = alert?.expiresAt?.toMillis?.() ?? alert?.expiresAtMillis ?? 0;
  return alert?.status === "ACTIVE" && Number(expires) > now &&
    isValidCoordinates(alert.latitude, alert.longitude);
}

// A ~330-metre grid prevents community viewers from receiving a precise
// address or continuous street-level trace. Exact GPS is admin/owner only.
function coarsePosition(latitude, longitude) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!isValidCoordinates(lat, lon)) throw new Error("Invalid GPS position");
  const latStep = 0.003;
  const lonStep = 0.003 / Math.max(0.3, Math.cos(lat * Math.PI / 180));
  return {
    latitude: Number((Math.round(lat / latStep) * latStep).toFixed(6)),
    longitude: Number((Math.round(lon / lonStep) * lonStep).toFixed(6)),
    uncertaintyMeters: 250,
  };
}

function safetyProjection(id, data, { owner = false, admin = false } = {}) {
  const own = owner || admin;
  const publicPosition = coarsePosition(data.latitude, data.longitude);
  return {
    id,
    status: data.status,
    ...(own ? { category: data.category } : {}),
    latitude: own ? Number(data.latitude) : publicPosition.latitude,
    longitude: own ? Number(data.longitude) : publicPosition.longitude,
    accuracyMeters: own ? Number(data.accuracyMeters || 0) : publicPosition.uncertaintyMeters,
    exactLocation: own,
    expiresAtMillis: data.expiresAt?.toMillis?.() || 0,
    updatedAtMillis: data.lastUpdatedAt?.toMillis?.() || data.createdAt?.toMillis?.() || 0,
    ...(admin ? { createdBy: data.createdBy } : {}),
  };
}

function movedEnough(a, b, kilometres = 0.2) {
  return calculateDistance(a.latitude, a.longitude, b.latitude, b.longitude) >= kilometres;
}

module.exports = {
  SAFETY_LIFETIME_MS, SAFETY_RADIUS_KM, CATEGORY_DEPARTMENTS,
  isActiveSafety, coarsePosition, safetyProjection, movedEnough,
};
