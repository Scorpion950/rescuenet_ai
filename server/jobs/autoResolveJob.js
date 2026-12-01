const cron = require("node-cron");
const db = require("../config/firebase");
const { processNotificationJobs, processNotificationCleanupJobs, queueNotificationCleanup } =
  require("../services/notifications");
const { expiryMillis } = require("../utils/incidentLifecycle");

let busy = false;
let legacyCursor = null;
function startAutoResolveJob() {
  cron.schedule("* * * * *", async () => {
    if (busy) return;
    busy = true;
    try {
      await processNotificationJobs();
      await processNotificationCleanupJobs();
      // Expiration removes items from public visibility; it does not claim
      // a responder resolved them or erase audit/evidence records.
      const now = Date.now();
      const expired = await db.collection("reports")
        .where("expiresAt", "<=", db.admin.firestore.Timestamp.fromMillis(now))
        .limit(100).get();
      for (const item of expired.docs) {
        if (["EXPIRED", "ARCHIVED", "RESOLVED", "REJECTED"].includes(item.data().status)) {
          await item.ref.update({ expiresAt: db.admin.firestore.FieldValue.delete() });
          continue;
        }
        const batch = db.batch();
        batch.update(item.ref, {
          status: "EXPIRED", expiredAt: db.admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: db.admin.firestore.FieldValue.serverTimestamp(),
          expiresAt: db.admin.firestore.FieldValue.delete(),
        });
        queueNotificationCleanup(batch, "incident", item.id);
        await batch.commit();
      }
      // Safety records contain precise live GPS and must be removed when the
      // 15-minute session expires, not merely hidden from the public map.
      const expiredSafety = await db.collection("safety_alerts")
        .where("expiresAt", "<=", db.admin.firestore.Timestamp.fromMillis(now))
        .limit(100).get();
      for (const item of expiredSafety.docs) {
        await db.runTransaction(async (tx) => {
          const current = await tx.get(item.ref);
          if (!current.exists || current.data().expiresAt.toMillis() > Date.now()) return;
          const userRef = db.collection("users").doc(current.data().createdBy);
          const user = await tx.get(userRef);
          tx.delete(item.ref);
          if (user.data()?.activeSafetyAlertId === item.id)
            tx.update(userRef, { activeSafetyAlertId: db.admin.firestore.FieldValue.delete() });
          queueNotificationCleanup(tx, "safety", item.id);
        });
      }
      // Legacy reports may lack expiresAt. The API also enforces expiry at
      // read-time, even when the scheduled worker cannot run on Render.
      let legacyQuery = db.collection("reports").where("createdAt", "<=",
        db.admin.firestore.Timestamp.fromMillis(now - 3 * 60 * 60 * 1000))
        .orderBy("createdAt").limit(200);
      if (legacyCursor) legacyQuery = legacyQuery.startAfter(legacyCursor);
      const older = await legacyQuery.get();
      legacyCursor = older.size === 200 ? older.docs[older.docs.length - 1] : null;
      for (const item of older.docs) {
        if (item.data().expiresAt || expiryMillis(item.data()) > now ||
            ["EXPIRED", "ARCHIVED", "RESOLVED", "REJECTED"].includes(item.data().status)) continue;
        const batch = db.batch();
        batch.update(item.ref, { status: "EXPIRED",
          expiredAt: db.admin.firestore.FieldValue.serverTimestamp() });
        queueNotificationCleanup(batch, "incident", item.id);
        await batch.commit();
      }
    } catch (error) {
      console.error("Background job failed:", error);
    } finally {
      busy = false;
    }
  });
}

module.exports = { startAutoResolveJob };
