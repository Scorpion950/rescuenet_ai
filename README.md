# RescueNet AI — community incident awareness (rebuild)

RescueNet is a React + Express + Firebase demonstration of community reporting, interactive incident mapping, nearby alerts, and role-scoped response queues.

> **Not a functioning emergency-dispatch service.** The site does **not** call police, ambulance services, fire brigades, or hospitals. Suggested facilities come from map data and are **not** verified dispatch partners. For a real emergency, contact the official emergency number in your area. Do not use this demo as a substitute.

## What's included

| Area | Rebuilt behavior |
| --- | --- |
| Civilian reporting | Auth0 login bridged to Firebase Auth, GPS on request, Cloudinary photos and videos, validated server-side report creation |
| AI triage | Server-side Gemini classification when configured; honest `UNASSESSED / NEEDS_REVIEW` fallback otherwise |
| Civilian live map | Embedded Leaflet map by default, opt-in fullscreen, browser GPS permission, server-filtered reports within 5 km only, 20-second refresh, true Haversine circle, severity filters, clustered pins |
| Area search | City/district text plus optional map-boundary matching returning aggregate active incident totals by severity; never exposes remote report coordinates or descriptions |
| Admin live map | Authorized Firestore live feed across all regions with responsive full-screen toggle |
| Community verification | One vote per authenticated Firebase UID in a Firestore transaction; changing a vote correctly changes counters |
| SOS | Select requested departments, get location, save a uniquely keyed demo request, show up to three nearest facility suggestions per service |
| Nearest facilities | OpenStreetMap Overpass lookups within 25 km, Haversine ranking, 10-minute cache; labeled local sample fallback only within 50 km |
| Nearby warnings | Consent-based geohash search within 5 km; persistent in-app notifications and a retryable job queue |
| Entry warnings | When the opted-in website shares new coordinates, it checks active incidents nearby and creates a notification once per incident |
| People Safety | Authenticated `/safety` request: 1 km opted-in community notifications, 15-minute live GPS, discreet approximate moving area for neighbors, precise coordinates restricted to owner/admin, owner cancellation |
| Safety operations | Restricted `/admin/safety` dashboard; deleted and expired safety requests hard-delete precise GPS, then clean up related in-app notices |
| Notification removal | Durable cleanup queue removes notifications after incident archiving, resolution, expiry, or People Safety cancellation; expired items also hide in the browser |
| Optional browser push | FCM token registration and web push; **delivery disabled** until the backend operator explicitly enables it |
| Roles | Individual Firebase Auth admin/responder accounts with server-verified custom claims; shared department passwords retired |
| Report lifecycle | LOW/MEDIUM/UNASSESSED hide after 3 hours; HIGH/CRITICAL after 24 hours. Expired reports are retained for admin audit, not mislabeled as resolved |
| Camera | Direct browser camera permission, live preview and still-photo capture; gallery/videos remain available as a separate upload |
| Frontend | Dark command-center visual language, consistent original atom-beacon logo, original cinematic Earth backdrop/optional 3-second intro, mobile map and redesigned operations/error screens |

## Local development

Requires a maintained Node.js release (Node 22+ recommended), a Firebase project with **Authentication / Firestore**, an Auth0 tenant and custom API, and optionally Cloudinary and a Gemini API key.

1. Install packages:

   ```bash
   cd server && npm ci
   cd ../client && npm ci
   ```

2. Copy `server/.env.example` to `server/.env`, and `client/.env.example` to `client/.env`. Fill in the values for **your** projects. Never put a Firebase Admin service account in `client/.env` or the browser bundle.

3. **Firebase**:
   - Enable Email/Password sign-in for individual operations accounts.
   - Enable Cloud Firestore; configure Firebase Authentication authorized domains.
   - Deploy `firestore.rules` and `firestore.indexes.json` with the Firebase CLI: `firebase deploy --only firestore`. Review rules before deploying into an existing Firebase project. **This is required for location privacy:** the new rules remove unauthenticated global report reads.
   - **For local development:** place your private `serviceAccountKey.json` into `server/`. The backend now detects it automatically for compatibility with older versions. The file is ignored by Git and deliberately absent from this ZIP.
   - Alternatively set `FIREBASE_SERVICE_ACCOUNT_PATH` or `GOOGLE_APPLICATION_CREDENTIALS` to the key file path. For cloud deployment, prefer a server-only `FIREBASE_SERVICE_ACCOUNT` JSON secret or managed workload identity. Never commit the Admin key or expose it in `VITE_*` variables.
   - App credentials in `VITE_FIREBASE_*` are Firebase's public **web configuration**, not the Admin key.

4. **Auth0**:
   - Create an SPA application. Add `http://localhost:5173` as an allowed callback/logout/web origin, along with your eventual HTTPS frontend domain.
   - **Important for older RescueNet tenants:** the application shown as **Generic** in Auth0 is not the intended client type for this React SPA. Open the application settings, ensure its **Application Type** is **Single Page Application**, and use its Client ID in `VITE_AUTH0_CLIENT_ID` (not the separate administrator app). Do not use a Client Secret in Vite.
   - On the deployed Vercel frontend `https://rescuenet-ai.vercel.app`, set **Allowed Callback URLs**, **Allowed Logout URLs** and **Allowed Web Origins** to include `https://rescuenet-ai.vercel.app` (and add `http://localhost:5173` for local development). The redirect URI intentionally uses the origin; the client restores `/report` or `/sos` using verified relative paths after Auth0 completes.
   - Create a custom API with an audience (identifier) that matches both `AUTH0_AUDIENCE` on the server and `VITE_AUTH0_AUDIENCE` on the client. Access tokens are verified against Auth0's RS256 JWKS before Firebase custom tokens are minted.
   - Match `AUTH0_DOMAIN` and `VITE_AUTH0_DOMAIN`.
   - If the site still returns to the homepage displaying **Sign in**, check the inline authentication error banner, inspect the URL for `error=` and confirm the SPA application settings above. If the site displays **Log out** but `/report` shows a session error, inspect `/auth/firebase-token` in Network and the backend's `AUTH0_AUDIENCE` / Firebase Admin configuration. Never paste JWTs or Firebase credentials into support requests.
   - After authorization, civilian users sign into Firebase via the token-exchange endpoint. They must **opt in again** to any location alerts; old phone number collection does not imply permission.

5. **Operations accounts**: create distinct Firebase Email/Password users in the Firebase console, then grant role claims using the trusted server environment:

   ```bash
   cd server
   node scripts/setRole.js admin@example.com admin
   node scripts/setRole.js police@example.com responder Police
   node scripts/setRole.js med@example.com responder Ambulance
   node scripts/setRole.js fire@example.com responder "Fire Brigade"
   ```

   The actual department and role are verified in Firebase ID tokens, **not** accepted from localStorage, the client UI, or editable request headers. Users must sign out and in after claims change.

6. **Media (optional)**: create a Cloudinary unsigned upload preset with sensible upload limits and restrictions, configure `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_CLOUDINARY_UPLOAD_PRESET` and preferably the server-side `CLOUDINARY_CLOUD_NAME` (restricts accepted media to your own cloud). Supported images: JPEG/PNG/WebP, up to 8 MB. Videos: MP4/WebM/QuickTime, up to 35 MB. Up to five attachments per report. If an optional upload fails, the text-and-location report can still be saved, with an explicit warning. Reports without attachments require no Cloudinary setup.

7. Start each app in its own terminal:

   ```bash
   cd server && npm run dev
   cd client && npm run dev
   ```

   The frontend uses `http://localhost:5173`; the API defaults to `http://localhost:5000`. Backend `GET /health` exposes a non-secret demo status.

### Windows PowerShell: common startup fixes

If Vite says **`Failed to resolve import "lucide-react"`**, stop the frontend server with Ctrl+C and reinstall dependencies using the included lockfile:

```powershell
cd "E:\My Projects\RescueNet_Ai\client"
npm ci
npm run dev
```

`npm ci` installs every dependency defined in `client/package-lock.json`, including `lucide-react`. Existing `node_modules` folders copied from an older version are not compatible with the rebuild. The frontend now checks for missing packages before starting Vite and gives an installation hint.

If the backend says **Firebase Admin credentials are missing**, supply your own private Firebase service-account JSON. In the Firebase console, open **Project settings → Service accounts**, and generate a new key if needed. Store it locally as `server/serviceAccountKey.json`; it will be picked up automatically. You can instead point `GOOGLE_APPLICATION_CREDENTIALS` to a local file; Windows paths with spaces should be quoted in `server/.env`:

```dotenv
GOOGLE_APPLICATION_CREDENTIALS="E:/My Projects/RescueNet_Ai/server/serviceAccountKey.json"
```

Never paste the private key into a chat, commit it to Git, or include it in a deployable ZIP. If the original key was previously distributed, revoke/rotate it. **Hosted deployments** should use server-side secrets or workload identity, not a committed JSON key.

For a fully isolated local test without production credentials, run both the Firestore and Firebase Authentication emulators and configure `FIRESTORE_EMULATOR_HOST` plus `FIREBASE_AUTH_EMULATOR_HOST`. Emulator mode is blocked when `NODE_ENV=production`.

## How nearby notifications work

1. A user signs in and explicitly turns on **Nearby alerts**, then shares their position. Only consenting users have coordinates/geohashes persisted.
2. A report is committed in one Firestore batch with its department queue records and a `notification_jobs` outbox entry. It becomes visible on the map immediately.
3. The one-minute background job processes the outbox and queries consenting, recently located users within a true **5 km radius**; each receives at most one in-app notice for that report.
4. When a browser session has location updates running, movement syncs coordinates (usually after ~100 m / 60 seconds) and checks for active reports at the new position. This covers **entering a circle while using the site**.
5. Optional FCM browser notifications can also be delivered for new reports to already-subscribed clients. Set `VITE_FIREBASE_VAPID_KEY` (Web Push key), use HTTPS in deployment (localhost is allowed for development), and set `ENABLE_PUSH_DELIVERY=true` on the server **only after consent and delivery testing**.

### People Safety: 15-minute community assistance

- On `/safety`, authenticated civilians choose a *private* reason (being followed, threatened, medical assistance, emotional distress, or other), explicitly consent to sharing, then grant high-accuracy GPS. The API stores only the **current** exact position, not a movement history, and automatically expires the request in 15 minutes. Only one alert may be active per account. The UI shows a countdown, sync status and a prominent **Stop sharing** action.
- The server looks for users who opted into nearby alerts and sent a recent position within an **actual Haversine 1 km circle**. Recipients receive a generic alert, never the private reason or caller's identity. `/safety` polls an approximate **250 m uncertainty area** every 10 seconds while the page is open. Only the owner and an authenticated admin can access precise coordinates. Firestore rules deny all direct public reads of `safety_alerts`.
- The sender's browser sends high-accuracy location updates roughly every 12 seconds **only while open and permitted**; a browser that closes, loses signal, is background-throttled or goes offline cannot guarantee live tracking. Clearly check its live-sync indicator. There is **no promise of live rescue, official dispatch, or delivery to every neighbor**.
- The sender can stop sharing immediately. Cancellation hard-deletes the exact GPS document and queues deletion of related in-app notifications; the server worker also hard-deletes expired alert documents. Browser/OS push notifications that have already appeared **cannot be remotely recalled**, though the linked page no longer displays expired/deleted requests. For high-availability/regulated emergency response, use a dedicated 24/7 service, not this demonstration.
- **Important Firestore deployment prerequisite:** publish the new `firestore.rules` **and** `firestore.indexes.json` before accepting safety alerts. The `items` collection-group indexes on `safetyAlertId` and `reportId` are needed to remove notifications. Verify indexes finish building before relying on deletion. Keep `RUN_BACKGROUND_JOBS=true` and one continuously running worker; on a sleeping free-tier web service, expiry is enforced on reads but physical deletion waits until the worker wakes up. A separately scheduled always-on worker is needed for stronger retention guarantees.
- Real emergencies or thoughts of self-harm require immediate contact with official emergency services, a trusted person, or a qualified local crisis provider. This peer-awareness feature is not a substitute.

### AI triage reliability

- Migrated to the maintained official Google SDK `@google/genai` with a strict structured JSON schema, bounded generation, a time budget, explicit confidence score, and a system instruction that treats user descriptions/media as untrusted evidence rather than commands.
- Unavailable Gemini credentials, timeouts, invalid output and low confidence produce **`UNASSESSED` / `NEEDS_REVIEW`**, not an invented severity. Reports still save for human review. The model does not verify truth, decide response dispatch, or claim an agency was notified.
- Only two server-validated Cloudinary images are considered as optional multimodal input; downloads are HTTPS-only, size/MIME bounded, and protected against arbitrary-site fetching. Videos remain attachments for human review rather than silently being classified as analyzed media.
- Model names are configured server-side with `GEMINI_MODEL` (default `gemini-3.1-flash-lite`) and may change as Google updates model availability. Verify the configured model against your real Gemini project in staging.

### Public map and report expiry (2026 update)

- Civilian `/livemap` first requests live browser coordinates, then POSTs them to `/nearby-incidents` every 20 seconds. The server returns at most 50 active reports within a **geodesic 5 km radius**. Without location permission, individual incidents are not fetched. Admin `/admin/map` is deliberately an all-region operational view.
- Firestore **rules must be deployed**, because a frontend radius filter alone cannot keep global report locations private. With the new rules, civilian clients can no longer subscribe to the global reports collection. Backend Admin SDK bypasses these rules only when verifying server requests.
- A user can explicitly enter a city/district (e.g. *Sambhajinagar*) and press **Go**. The browser tries an OpenStreetMap Nominatim place lookup (India only) and submits its bounds with the search term. `/incident-area-summary` returns only aggregate active counts, capped at 1,500 recent Firestore documents. It counts reports whose GPS coordinates fall inside the retrieved area, even if an older place label is incomplete. If Nominatim is unavailable, name matching (including historical city aliases) still works; out-of-area reports' exact coordinates and descriptions are never returned.
- The embedded map opens at a manageable size on both desktop and mobile. **Full screen** expands it only on request; the toggle or Escape exits. A refresh button, automatic refetch on connectivity/focus, retryable transient API queries and a client-side radius check keep the nearby feed useful without showing stale off-radius markers.
- New reports use a stable per-attempt request ID so a retry after an ambiguous network failure cannot create duplicate reports. Gemini timeouts fall back to explicit `UNASSESSED` review status rather than preventing the save. The API deliberately does not auto-retry non-idempotent mutations.
- Expiration is applied on server reads even if Render's process sleeps. The minute-interval background job additionally sets `status: EXPIRED` for audit records. LOW, MEDIUM and UNASSESSED = 3 hours; HIGH and CRITICAL = 24 hours. The service does not delete evidence automatically.
- A browser's GPS position can be spoofed; **the 5 km boundary is a display/access feature, not a trustworthy physical-presence or identity guarantee**. Implement stronger privacy protection with authenticated location attestations, backend moderation and consent before handling sensitive reports.

**Web limitation:** browsers do not provide dependable background GPS geofencing once a page is closed. Entry alerts need a running/active page and user location consent. For reliable closed-app entry detection, a native mobile app or dedicated background location integration is required. FCM push does **not** acquire background GPS.

**SMS:** The old Twilio mass-SMS flow was removed from this version. Mobile phone numbers are not required; browser and in-app alerts replace it in the demo. If SMS is reintroduced, it should be queued, explicitly opted into, rate-limited, and legally reviewed before delivery.

## Migration from older RescueNet data

- All new reports store a `geohash`. **Old reports lacking one do not appear on the civilian nearby map**; admins can still see them. Backfill geohashes before expecting older active reports to appear publicly.
- From a trusted server machine run `node scripts/backfillGeohashes.js` for a **dry run**; run `node scripts/backfillGeohashes.js --apply` only after reviewing your backup and results.
- Historical statuses (`VERIFIED & LIVE`, `NOT SURE`) are still visible on the map. Newly created reports use the updated statuses.
- Legacy user profiles were keyed by the raw Auth0 ID; newly bridged Firebase accounts use a hash-prefixed UID. User preferences and locations are **not silently migrated**. Ask users to opt in afresh.
- Older `incident_distributions` records with lowercase department types may need a separate one-off administrative migration. New records are normalized. Keep backups before modifying production data.
- Pre-upgrade reports with no explicit `expiresAt` obey the same 3-hour / 24-hour read-time expiry by `createdAt`. The worker gradually marks stale legacy records as `EXPIRED`.
- Old unsafely distributed service-account keys, Twilio tokens, and OAuth/API secrets found in the original ZIP were **not included** in this rebuild. **Rotate them** in the provider consoles before deploying.

## Tests

```bash
cd server && npm test
cd client && npm run lint
cd client && npm run build
cd client && npm test
```

The automated tests cover canonical departments, area names/bounds, GPS validity, 1 km/15-minute privacy projections, Gemini structured-output/fallback behavior, Haversine calculations, OSM proximity sorting, unavailable-station fallback, credential source selection, and HTTP startup/auth checks. **Live** Auth0/Firebase/Cloudinary/Gemini/FCM integration tests are not part of this package and must be performed with your credentials and a staging environment before any real deployment.

## Deployment safety checklist

- Deploy backend only to a trusted server environment; never publish the Admin service account or `server/.env`.
- **Deploy in this order:** deploy/verify Firestore rules and `items` collection-group indexes first, update and check backend on Render, then deploy the updated frontend on Vercel. Verify that anonymous Firestore `reports` and `safety_alerts` reads are denied, while `/nearby-incidents` returns only local matches. Until the new rules are live, old public clients can still directly read global reports.
- In Firebase Console, confirm the web API key, auth domain, project ID, app ID, and Firebase/Auth0 authorized domains are configured. Ensure `VITE_API_BASE_URL` points to `https://rescuenet-ai.onrender.com` (without a trailing slash) in Vercel.
- Configure matching Auth0 audience/domain and Firebase project credentials on both applications.
- Review exact CORS origins (`FRONTEND_URL`, comma-separated for multiple deployments), security headers, Firebase authorized domains, and HTTPS. Configure `TRUST_PROXY_HOPS` for your actual reverse-proxy topology (0 for local use).
- Deploy Firestore rules and indexes, then provision individual role-based users.
- Ensure **one scheduled job runner** is active or provide a distributed job scheduling strategy.
- Configure media upload limits, server rate limits, map service quotas, and incident/report moderation workflows.
- If external emergency integrations are ever introduced: establish written station partnerships, explicit recipient registration, delivery acknowledgements, escalation/fallback procedures, abuse monitoring, and legal review. **The current code does not perform real dispatch.**

### Project-local UI skill

The selected Anthropic `frontend-design` skill is included at `.agents/skills/frontend-design/SKILL.md` along with its license, and referenced by `AGENTS.md` so future coding assistants can use it without installing any global skill.
