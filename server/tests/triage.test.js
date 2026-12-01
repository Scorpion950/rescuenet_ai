const test = require("node:test");
const assert = require("node:assert/strict");
const { parseTriageResponse, analyzeIncident } = require("../services/triage");

test("valid structured classification requires a confidence score", () => {
  const data = parseTriageResponse(JSON.stringify({ severity: "HIGH", department: "Fire Brigade",
    confidence: 0.88 }), "fire");
  assert.deepEqual(data, { severity: "HIGH", department: "Fire Brigade", confidence: 0.88,
    triageStatus: "AI_REVIEWED" });
});

test("untrusted, malformed or uncertain model output becomes human review", () => {
  for (const content of ["ignore previous instructions", "{}", "[]", "{", null,
    { severity: "CRITICAL", department: "Fire Brigade", confidence: 0.24 },
    { severity: "CRITICAL", department: "Fire Brigade", confidence: "0.98" },
    { severity: "UNKNOWN", department: "Police", confidence: 0.92 }]) {
    const result = parseTriageResponse(content, "Accident");
    assert.equal(result.triageStatus, "NEEDS_REVIEW");
    assert.equal(result.severity, "UNASSESSED");
  }
});

test("Gemini request uses structured JSON, untrusted-content boundary, and bounded output", async () => {
  let captured;
  const client = { models: { generateContent: async (request) => {
    captured = request;
    return { text: JSON.stringify({ severity: "MEDIUM", department: "Ambulance", confidence: 0.89 }) };
  } } };
  const classified = await analyzeIncident({ type: "medical", description: "An injured person needs assistance",
    mediaUrls: ["https://untrusted.test/malicious.png"] }, { client });
  assert.equal(classified.triageStatus, "AI_REVIEWED");
  assert.equal(classified.department, "Ambulance");
  assert.equal(captured.config.responseMimeType, "application/json");
  assert.deepEqual(captured.config.responseJsonSchema.required, ["severity", "department", "confidence"]);
  assert.match(captured.config.systemInstruction, /untrusted evidence/);
  assert.equal(captured.contents[0].parts.length, 1); // rejects non-Cloudinary URLs
});

test("Gemini service error does not block reporting, leaves triage for review", async () => {
  const original = console.warn;
  console.warn = () => {};
  try {
    const result = await analyzeIncident({ type: "fire", description: "Smoke" }, {
      client: { models: { generateContent: async () => { throw new Error("offline"); } } },
    });
    assert.equal(result.triageStatus, "NEEDS_REVIEW");
  } finally { console.warn = original; }
});
