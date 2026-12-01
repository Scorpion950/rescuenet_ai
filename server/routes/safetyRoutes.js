const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { civilianAuth, adminAuth } = require("../middleware/authMiddleware");
const {
  createSafetyAlert, mySafetyAlert, nearbySafetyAlerts,
  updateSafetyLocation, cancelSafetyAlert, adminSafetyAlerts,
} = require("../controllers/safetyController");

const router = express.Router();
router.get("/safety-alerts/admin", adminAuth, adminSafetyAlerts);
router.get("/safety-alerts/me", civilianAuth, mySafetyAlert);
router.get("/safety-alerts/nearby", civilianAuth, nearbySafetyAlerts);
router.post("/safety-alerts", civilianAuth, rateLimit({
  windowMs: 60 * 60 * 1000, limit: 4,
  keyGenerator: (req) => req.auth.uid,
  standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Safety alert limit reached. For immediate danger, contact emergency services directly." },
}), createSafetyAlert);
router.put("/safety-alerts/:id/location", civilianAuth, rateLimit({
  windowMs: 15 * 60 * 1000, limit: 110,
  keyGenerator: (req) => req.auth.uid,
  standardHeaders: "draft-8", legacyHeaders: false,
}), updateSafetyLocation);
router.delete("/safety-alerts/:id", civilianAuth, cancelSafetyAlert);
module.exports = router;
