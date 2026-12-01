export function validPosition(report) {
  const lat = Number(report.latitude);
  const lon = Number(report.longitude);
  return Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 &&
    report.latitude !== null && report.latitude !== undefined &&
    report.longitude !== null && report.longitude !== undefined;
}

function timestampMillis(value) {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  const seconds = value.seconds ?? value._seconds;
  return Number.isFinite(seconds) ? seconds * 1000 : 0;
}

export function activeUntil(report) {
  const explicit = timestampMillis(report.expiresAt);
  if (explicit) return explicit;
  const created = timestampMillis(report.createdAt);
  if (!created) return 0;
  return created + (["HIGH", "CRITICAL"].includes(report.severity) ? 24 : 3) * 60 * 60 * 1000;
}
