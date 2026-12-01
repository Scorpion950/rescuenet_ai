const { createHash } = require("node:crypto");
const db = require("../config/firebase");
const { geoHash, geoQuery, notifySafetyNearby, queueNotificationCleanup,
  processNotificationCleanupJobs, processNotificationJobs } = require("../services/notifications");
const { isValidCoordinates } = require("../utils/validation");
const { SAFETY_LIFETIME_MS, SAFETY_RADIUS_KM, CATEGORY_DEPARTMENTS,
  isActiveSafety, safetyProjection, movedEnough } = require("../utils/safety");

const idPattern = /^s_[a-f\d]{40}$/;
const uuidPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const timestamps = db.admin.firestore.Timestamp;
const fields = db.admin.firestore.FieldValue;

function correctAccuracy(value) {
  const accuracy = Number(value);
  return Number.isFinite(accuracy) ? Math.max(0, Math.min(50000, accuracy)) : 0;
}

function scheduleDelivery() {
  setImmediate(() => processNotificationJobs().catch((error) =>
    console.warn("Safety delivery queued for retry:", error.message)));
}

function scheduleCleanup() {
  setImmediate(() => processNotificationCleanupJobs().catch((error) =>
    console.warn("Safety notification cleanup queued for retry:", error.message)));
}

async function createSafetyAlert(req, res) {
  const { latitude, longitude, category, clientRequestId } = req.body || {};
  if (!isValidCoordinates(latitude, longitude) ||
      !Object.hasOwn(CATEGORY_DEPARTMENTS, category) ||
      typeof clientRequestId !== "string" || !uuidPattern.test(clientRequestId)) {
    return res.status(400).json({ error: "Choose a help type and share a valid GPS position." });
  }
  const id = "s_" + createHash("sha256")
    .update(req.auth.uid + ":" + clientRequestId).digest("hex").slice(0, 40);
  const alertRef = db.collection("safety_alerts").doc(id);
  const userRef = db.collection("users").doc(req.auth.uid);
  const expiryMillis = Date.now() + SAFETY_LIFETIME_MS;
  try {
    const result = await db.runTransaction(async (tx) => {
      const [userDoc, saved] = await Promise.all([tx.get(userRef), tx.get(alertRef)]);
      if (saved.exists && isActiveSafety(saved.data())) return { existing: saved.data() };
      const previousId = userDoc.data()?.activeSafetyAlertId;
      if (previousId && previousId !== id) {
        const old = await tx.get(db.collection("safety_alerts").doc(previousId));
        if (old.exists && isActiveSafety(old.data())) return { conflict: true };
      }
      if (saved.exists) return { conflict: true };
      const createdAt = fields.serverTimestamp();
      const alert = {
        createdBy: req.auth.uid,
        category,
        status: "ACTIVE",
        latitude: Number(latitude), longitude: Number(longitude),
        accuracyMeters: correctAccuracy(req.body.accuracyMeters),
        geohash: geoHash(latitude, longitude),
        createdAt, lastUpdatedAt: createdAt,
        expiresAt: timestamps.fromMillis(expiryMillis),
        lastBroadcastLatitude: Number(latitude),
        lastBroadcastLongitude: Number(longitude),
        lastBroadcastAt: createdAt,
      };
      tx.create(alertRef, alert);
      tx.set(userRef, { activeSafetyAlertId: id }, { merge: true });
      tx.create(db.collection("notification_jobs").doc(id), {
        kind: "SAFETY", safetyAlertId: id, status: "PENDING", attempts: 0,
        createdAt,
      });
      return { created: alert };
    });
    if (result.conflict) {
      return res.status(409).json({ error: "A safety alert is already active. Open People Safety to manage it." });
    }
    const data = result.existing || result.created;
    res.status(result.existing ? 200 : 201).json({
      success: true, alreadySaved: !!result.existing,
      alert: {
        id, category: data.category, status: "ACTIVE", latitude: data.latitude, longitude: data.longitude,
        expiresAtMillis: data.expiresAt.toMillis(), exactLocation: true,
        updatedAtMillis: data.lastUpdatedAt?.toMillis?.() || Date.now(),
      },
      message: "People Safety alert saved. Nearby consenting users can be notified; no emergency service was dispatched.",
    });
    if (!result.existing) scheduleDelivery();
  } catch (error) {
    console.error("Safety alert creation failed:", error);
    return res.status(500).json({ error: "Safety alert could not be saved. Contact emergency services directly if you're in danger." });
  }
}

async function mySafetyAlert(req, res) {
  res.set("Cache-Control", "no-store");
  try {
    const user = await db.collection("users").doc(req.auth.uid).get();
    const id = user.data()?.activeSafetyAlertId;
    if (!id || !idPattern.test(id)) return res.json({ alert: null });
    const found = await db.collection("safety_alerts").doc(id).get();
    if (!found.exists || found.data().createdBy !== req.auth.uid ||
        !isActiveSafety(found.data())) return res.json({ alert: null });
    res.json({ alert: safetyProjection(id, found.data(), { owner: true }) });
  } catch (error) {
    console.error("Owner safety lookup failed:", error);
    res.status(500).json({ error: "Could not check your safety alert." });
  }
}

async function nearbySafetyAlerts(req, res) {
  res.set("Cache-Control", "no-store");
  try {
    const profile = await db.collection("users").doc(req.auth.uid).get();
    const user = profile.data();
    const updatedAt = user?.locationUpdatedAt?.toMillis?.() || 0;
    if (!user?.alertsEnabled || !isValidCoordinates(user.latitude, user.longitude) ||
        Date.now() - updatedAt > 15 * 60 * 1000) {
      return res.status(403).json({
        error: "Enable nearby alerts and refresh your GPS location to view People Safety requests.",
      });
    }
    const matches = await geoQuery("safety_alerts", user.latitude, user.longitude, SAFETY_RADIUS_KM);
    res.json({ alerts: matches.filter((item) => item.createdBy !== req.auth.uid &&
      isActiveSafety(item)).slice(0, 30).map((item) => safetyProjection(item.id, item)) });
  } catch (error) {
    console.error("Nearby safety lookup failed:", error);
    res.status(500).json({ error: "Could not refresh nearby help requests." });
  }
}

async function updateSafetyLocation(req, res) {
  const { latitude, longitude } = req.body || {};
  if (!idPattern.test(req.params.id) || !isValidCoordinates(latitude, longitude)) {
    return res.status(400).json({ error: "A valid safety alert and GPS position are required." });
  }
  const ref = db.collection("safety_alerts").doc(req.params.id);
  try {
    const result = await db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) return { code: 404, error: "This safety alert no longer exists." };
      const data = snapshot.data();
      if (data.createdBy !== req.auth.uid) return { code: 403, error: "You can only update your own location." };
      if (!isActiveSafety(data)) return { code: 410, error: "This safety alert has ended." };
      const now = Date.now();
      const broadcast = movedEnough({ latitude: data.lastBroadcastLatitude ?? data.latitude,
        longitude: data.lastBroadcastLongitude ?? data.longitude }, { latitude, longitude }) ||
        now - (data.lastBroadcastAt?.toMillis?.() || 0) > 120000;
      tx.update(ref, {
        latitude: Number(latitude), longitude: Number(longitude),
        geohash: geoHash(latitude, longitude),
        accuracyMeters: correctAccuracy(req.body.accuracyMeters),
        lastUpdatedAt: fields.serverTimestamp(),
        ...(broadcast ? {
          lastBroadcastLatitude: Number(latitude),
          lastBroadcastLongitude: Number(longitude),
          lastBroadcastAt: fields.serverTimestamp(),
        } : {}),
      });
      return { broadcast, expiresAtMillis: data.expiresAt.toMillis() };
    });
    if (result.error) return res.status(result.code).json({ error: result.error });
    res.json({ success: true, expiresAtMillis: result.expiresAtMillis, updatedAtMillis: Date.now() });
    if (result.broadcast) setImmediate(() => notifySafetyNearby(req.params.id)
      .catch((error) => console.warn("Moving safety notification retry needed:", error.message)));
  } catch (error) {
    console.error("Safety position update failed:", error);
    res.status(500).json({ error: "Could not refresh safety location." });
  }
}

async function cancelSafetyAlert(req, res) {
  if (!idPattern.test(req.params.id)) return res.status(400).json({ error: "Invalid safety alert." });
  const ref = db.collection("safety_alerts").doc(req.params.id);
  const userRef = db.collection("users").doc(req.auth.uid);
  try {
    const result = await db.runTransaction(async (tx) => {
      const [alert, user] = await Promise.all([tx.get(ref), tx.get(userRef)]);
      if (alert.exists && alert.data().createdBy !== req.auth.uid) {
        return { code: 403, error: "You can only cancel your own safety alert." };
      }
      if (!alert.exists) return { alreadyGone: true };
      if (alert.exists) tx.delete(ref); // No precise GPS history or cancelled snapshot retained.
      if (user.data()?.activeSafetyAlertId === req.params.id)
        tx.update(userRef, { activeSafetyAlertId: fields.delete() });
      queueNotificationCleanup(tx, "safety", req.params.id);
      return { success: true };
    });
    if (result.error) return res.status(result.code).json({ error: result.error });
    res.json({ success: true, message: "Sharing stopped. Nearby in-app notifications are being removed." });
    if (!result.alreadyGone) scheduleCleanup();
  } catch (error) {
    console.error("Safety cancellation failed:", error);
    res.status(500).json({ error: "Cancellation could not be confirmed. Retry or contact support." });
  }
}

async function adminSafetyAlerts(req, res) {
  res.set("Cache-Control", "no-store");
  try {
    const snapshot = await db.collection("safety_alerts")
      .where("status", "==", "ACTIVE").limit(200).get();
    const alerts = snapshot.docs.filter((doc) => isActiveSafety(doc.data()))
      .map((doc) => safetyProjection(doc.id, doc.data(), { admin: true }));
    res.json({ alerts });
  } catch (error) {
    console.error("Admin safety lookup failed:", error);
    res.status(500).json({ error: "Safety requests are temporarily unavailable." });
  }
}

module.exports = { createSafetyAlert, mySafetyAlert, nearbySafetyAlerts,
  updateSafetyLocation, cancelSafetyAlert, adminSafetyAlerts };
