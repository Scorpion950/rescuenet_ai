const { createHash } = require("node:crypto");
const db = require("../config/firebase");
const { analyzeIncident } = require("../services/triage");
const { findNearbyStations } = require("../services/stationLookup");
const { departmentsForIncident } = require("../utils/departments");
const { isValidCoordinates, cleanText } = require("../utils/validation");
const { normalizeArea, matchesArea, parseBounds, isInsideBounds } = require("../utils/areaSearch");
const { lifetimeMs, isVisibleReport } = require("../utils/incidentLifecycle");
const { geoHash, geoQuery, queueIncidentNotifications, processNotificationJobs,
  queueNotificationCleanup, processNotificationCleanupJobs } =
  require("../services/notifications");

function parseMediaUrls(raw) {
  if (!Array.isArray(raw) || raw.length > 5) return null;
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  const media = [];
  for (const item of raw) {
    if (!item || typeof item.url !== "string" ||
        !["image", "video"].includes(item.type)) return null;
    let url;
    try { url = new URL(item.url); } catch { return null; }
    // The server may run without a Cloudinary cloud setting; validate the
    // canonical CDN path regardless. If configured, enforce the exact cloud.
    const pathPattern = /^\/([a-zA-Z0-9_-]+)\/(image|video)\/upload\//;
    const match = url.pathname.match(pathPattern);
    if (url.protocol !== "https:" || url.hostname !== "res.cloudinary.com" ||
        !match || match[2] !== item.type || (cloud && match[1] !== cloud)) {
      return null;
    }
    media.push({ url: url.toString(), type: item.type });
  }
  return media;
}

async function createReport(req, res) {
  try {
    const type = cleanText(req.body.type, 80);
    const description = cleanText(req.body.description, 2000);
    const location = cleanText(req.body.location, 150) || "Location provided on map";
    const { latitude, longitude } = req.body;
    const mediaUrls = parseMediaUrls(req.body.mediaUrls || []);
    const requestId = req.body.clientRequestId;
    if (!type || description.length < 10 || !isValidCoordinates(latitude, longitude) ||
        mediaUrls === null || (requestId !== undefined &&
          (typeof requestId !== "string" || !/^[a-f\d-]{36}$/i.test(requestId)))) {
      return res.status(400).json({
        error: "Provide an incident type, a description (10+ characters), valid GPS coordinates, and valid media.",
      });
    }

    // Keep a stable ID across a reporter's retries. This prevents duplicate
    // community reports when a successful response is lost on a slow network.
    const reportId = requestId ? "r_" + createHash("sha256")
      .update(req.auth.uid + ":" + requestId).digest("hex").slice(0, 40) : null;
    const reportRef = reportId ? db.collection("reports").doc(reportId) :
      db.collection("reports").doc();
    if (reportId) {
      const saved = await reportRef.get();
      if (saved.exists) return res.status(200).json({
        success: true, reportId: reportRef.id, alreadySaved: true,
        triage: { severity: saved.data().severity },
        dispatchStatus: "DEMO_ONLY",
        message: "This report was already saved. No duplicate was created.",
      });
    }

    // Facility lookup and AI triage are independent. Run them together to
    // avoid unnecessary waits on cold starts and slow public map services.
    const [triage, allStations] = await Promise.all([
      analyzeIncident({ type, description, mediaUrls }),
      findNearbyStations(["Police", "Ambulance", "Fire Brigade"], latitude, longitude)
        .catch((error) => {
          console.warn("Station suggestions unavailable:", error.message);
          return { stations: [], source: "unavailable" };
        }),
    ]);
    const departments = departmentsForIncident(type, triage.department);
    const lookup = { ...allStations, stations: allStations.stations.filter((station) =>
      departments.includes(station.type)) };

    const timestamp = db.admin.firestore.FieldValue.serverTimestamp();
    const report = {
      type, description, location, mediaUrls,
      latitude: Number(latitude), longitude: Number(longitude),
      geohash: geoHash(latitude, longitude),
      severity: triage.severity,
      department: triage.department,
      triageStatus: triage.triageStatus,
      aiConfidence: triage.confidence,
      status: "PENDING",
      verifiedYes: 0, verifiedNo: 0, verifiedUnsure: 0,
      createdBy: req.auth.uid,
      createdAt: timestamp, updatedAt: timestamp,
      expiresAt: db.admin.firestore.Timestamp.fromMillis(Date.now() + lifetimeMs(triage.severity)),
    };

    const batch = db.batch();
    batch.create(reportRef, report);
    for (const department of departments) {
      const key = department.toLowerCase().replace(/[^a-z]+/g, "_");
      batch.create(db.collection("incident_distributions").doc(reportRef.id + "_" + key), {
        reportId: reportRef.id,
        responderType: department,
        stations: lookup.stations.filter((s) => s.type === department),
        latitude: Number(latitude), longitude: Number(longitude),
        type, severity: triage.severity, location,
        status: "PENDING", acknowledgedBy: [],
        createdAt: timestamp, updatedAt: timestamp,
      });
    }
    queueIncidentNotifications(batch, reportRef);
    try {
      await batch.commit();
    } catch (error) {
      if (reportId && (error.code === 6 || error.code === "already-exists")) {
        return res.status(200).json({
          success: true, reportId: reportRef.id, alreadySaved: true,
          triage, dispatchStatus: "DEMO_ONLY",
          message: "This report was already saved. No duplicate was created.",
        });
      }
      throw error;
    }
    res.status(201).json({
      success: true, reportId: reportRef.id,
      triage, departments,
      nearbyStations: lookup.stations,
      stationSource: lookup.source,
      dispatchStatus: "DEMO_ONLY",
      message: "Report saved. Suggested facilities have not been contacted.",
    });
    // Attempt immediate delivery without delaying the reporter; the durable
    // outbox and scheduled worker retry if the process exits or delivery fails.
    setImmediate(() => processNotificationJobs().catch((error) =>
      console.warn("Immediate notification processing deferred:", error.message)
    ));
  } catch (error) {
    console.error("Report submission failed:", error);
    res.status(500).json({ error: "Could not save your report. Please retry." });
  }
}

async function getNearbyIncidents(req, res) {
  if (!isValidCoordinates(req.body.latitude, req.body.longitude)) {
    return res.status(400).json({ error: "Valid latitude and longitude are required." });
  }
  try {
    const reports = await geoQuery(
      "reports", Number(req.body.latitude), Number(req.body.longitude), 5
    );
    const active = reports.filter((r) => isVisibleReport(r));
    active.sort((a, b) => (b.createdAt?.toMillis?.() || 0) -
      (a.createdAt?.toMillis?.() || 0));
    res.json({ incidents: active.slice(0, 50).map((item) => ({
      id: item.id, type: item.type, description: item.description,
      location: item.location, latitude: item.latitude, longitude: item.longitude,
      severity: item.severity, status: item.status,
      mediaUrls: item.mediaUrls, verifiedYes: item.verifiedYes,
      verifiedNo: item.verifiedNo, verifiedUnsure: item.verifiedUnsure,
      createdAt: item.createdAt, expiresAt: item.expiresAt,
    })) });
  } catch (error) {
    console.error("Nearby report query failed:", error);
    res.status(500).json({ error: "Nearby incidents are temporarily unavailable." });
  }
}

// Search results are intentionally aggregate counts, never report descriptions,
// user identities, or off-radius coordinates. The endpoint is only called after
// an explicit search action by the visitor.
async function searchAreaIncidents(req, res) {
  const query = normalizeArea(cleanText(req.body.query, 80));
  if (query.length < 3) return res.status(400).json({ error: "Enter at least 3 characters." });
  const bounds = parseBounds(req.body.boundingBox);
  try {
    const cutoff = db.admin.firestore.Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000);
    const snapshot = await db.collection("reports").where("createdAt", ">=", cutoff)
      .orderBy("createdAt", "desc").limit(1500).get();
    const severityCounts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNASSESSED: 0 };
    let count = 0;
    for (const doc of snapshot.docs) {
      const report = doc.data();
      if (!isVisibleReport(report)) continue;
      if (!matchesArea(report.location, query) && !isInsideBounds(report, bounds)) continue;
      count++;
      severityCounts[report.severity] = (severityCounts[report.severity] || 0) + 1;
    }
    return res.json({ query, count, severityCounts, scope: "RECENT_ACTIVE_REPORTS",
      searchMethod: bounds ? "AREA_OR_NAME" : "NAME_ONLY",
      capped: snapshot.size === 1500 });
  } catch (error) {
    console.error("Area summary failed:", error.message);
    return res.status(500).json({ error: "Area summary is temporarily unavailable." });
  }
}

async function deleteReport(req, res) {
  const id = req.params.id;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    return res.status(400).json({ error: "Invalid report identifier." });
  }
  const ref = db.collection("reports").doc(id);
  const related = await db.collection("incident_distributions")
    .where("reportId", "==", id).get();
  const batch = db.batch();
  batch.update(ref, {
    status: "ARCHIVED",
    archivedAt: db.admin.firestore.FieldValue.serverTimestamp(),
    archivedBy: req.auth.uid,
  });
  for (const distribution of related.docs) {
    batch.update(distribution.ref, {
      status: "ARCHIVED",
      updatedAt: db.admin.firestore.FieldValue.serverTimestamp(),
    });
  }
  queueNotificationCleanup(batch, "incident", id);
  await batch.commit();
  res.json({ success: true });
  setImmediate(() => processNotificationCleanupJobs().catch((error) =>
    console.warn("Incident notification cleanup deferred:", error.message)));
}

module.exports = { createReport, getNearbyIncidents, searchAreaIncidents, deleteReport };
