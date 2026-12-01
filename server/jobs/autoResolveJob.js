const cron = require("node-cron");
const db = require("../config/firebase");
const { processNotificationJobs } = require("../services/notifications");
const { expiryMillis } = require("../utils/incidentLifecycle");

let busy = false;
let legacyCursor = null;
function startAutoResolveJob() {
  cron.schedule("* * * * *", async () => {
    if (busy) return;
    busy = true;
    try {
      await processNotificationJobs();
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
        await item.ref.update({
          status: "EXPIRED", expiredAt: db.admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: db.admin.firestore.FieldValue.serverTimestamp(),
          expiresAt: db.admin.firestore.FieldValue.delete(),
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
        await item.ref.update({ status: "EXPIRED",
          expiredAt: db.admin.firestore.FieldValue.serverTimestamp() });
      }
    } catch (error) {
      console.error("Background job failed:", error);
    } finally {
      busy = false;
    }
  });
}

module.exports = { startAutoResolveJob };
