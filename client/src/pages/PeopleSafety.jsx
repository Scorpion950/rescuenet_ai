import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Circle, MapContainer, TileLayer, Tooltip, useMap } from "react-leaflet";
import { AlertTriangle, ArrowUpRight, Check, CircleHelp, Clock3, Crosshair,
  HeartHandshake, LocateFixed, MapPin, Navigation, ShieldAlert, ShieldCheck,
  Signal, SignalZero, StopCircle, UsersRound } from "lucide-react";
import { apiFetch } from "../services/api";
import { useLocation } from "../context/LocationContext";
import { useSafety } from "../context/SafetyContext";

const HELP_TYPES = [
  { id: "FOLLOWED", heading: "Someone is following me", detail: "I feel watched or followed." },
  { id: "THREAT", heading: "I feel threatened", detail: "I need someone nearby to check on me." },
  { id: "MEDICAL", heading: "I need immediate assistance", detail: "I need help with a health or physical concern." },
  { id: "EMOTIONAL", heading: "I need someone to talk to", detail: "I am overwhelmed or feel unsafe alone." },
  { id: "OTHER", heading: "Something else", detail: "I need help, but prefer not to explain here." },
];

function Countdown({ deadline }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const initial = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { window.clearInterval(timer); window.clearTimeout(initial); };
  }, []);
  const remaining = Math.max(0, deadline - now);
  const minutes = String(Math.floor(remaining / 60000)).padStart(2, "0");
  const seconds = String(Math.floor((remaining % 60000) / 1000)).padStart(2, "0");
  return <span aria-label={now ? `${minutes} minutes and ${seconds} seconds remaining` : "Countdown loading"}>{now ? `${minutes}:${seconds}` : "--:--"}</span>;
}

function MoveToAlert({ position }) {
  const map = useMap();
  useEffect(() => { if (position) map.setView(position, Math.max(map.getZoom(), 13)); }, [position, map]);
  return null;
}

export default function PeopleSafety() {
  const { active, loading, cancelPending, tracking, error: safetyError, start, stop } = useSafety();
  const { requestLocation } = useLocation();
  const [category, setCategory] = useState("FOLLOWED");
  const [consent, setConsent] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [notice, setNotice] = useState("");
  const [nearby, setNearby] = useState([]);
  const [nearbyError, setNearbyError] = useState("");
  const [enabling, setEnabling] = useState(false);
  const [now, setNow] = useState(0);

  const refreshNearby = useCallback(async () => {
    try {
      const result = await apiFetch("/safety-alerts/nearby");
      setNearby(result.alerts || []);
      setNearbyError("");
    } catch (issue) {
      setNearby([]);
      setNearbyError(issue.message || "Nearby requests could not be loaded.");
    }
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(refreshNearby, 0);
    const timer = window.setInterval(refreshNearby, 10000);
    const onFocus = () => { if (document.visibilityState === "visible") refreshNearby(); };
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(initial);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [refreshNearby]);
  useEffect(() => {
    const initial = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => { window.clearInterval(timer); window.clearTimeout(initial); };
  }, []);

  const visible = nearby.filter((alert) => alert.expiresAtMillis > now);
  const sharing = active && active.expiresAtMillis > now;
  const firstPosition = visible.length ? [visible[0].latitude, visible[0].longitude] : null;

  async function begin(event) {
    event.preventDefault();
    if (!consent) return;
    setNotice("");
    try {
      await start(category);
      setNotice("Request saved. Nearby opted-in people may receive an in-app or browser notification.");
    } catch { /* SafetyContext displays the actionable error. */ }
  }

  async function cancel() {
    setNotice("");
    try {
      await stop();
      setConfirmStop(false);
      setNotice("Request cancelled. Live sharing has stopped and in-app notifications are being removed.");
    } catch { /* Keep cancel action available until the server confirms. */ }
  }

  async function enableNearby() {
    setEnabling(true);
    setNearbyError("");
    try {
      const profile = await apiFetch("/profile");
      if (!profile.profile?.alertsEnabled) {
        await apiFetch("/profile/preferences", { method: "PUT", body: { alertsEnabled: true } });
        window.dispatchEvent(new Event("rescuenet-alert-preference-change"));
      }
      const [latitude, longitude] = await requestLocation({ watch: true });
      await apiFetch("/profile/location", { method: "POST", body: { latitude, longitude } });
      await refreshNearby();
    } catch (issue) {
      setNearbyError(issue.message || "Could not enable nearby viewing. Check location permission.");
    } finally { setEnabling(false); }
  }

  return <main className="safety-page content-width">
    <div className="safety-heading">
      <div>
        <p className="section-label"><ShieldAlert size={17} /> Personal safety / neighbor assistance</p>
        <h1>Get through the next <em>15 minutes.</em></h1>
        <p>Ask consenting RescueNet users within 1 km to look out for you. You choose when to stop sharing.</p>
      </div>
      <div className="safety-time-mark"><Clock3 size={24} /><strong>15:00</strong><span>Maximum live window</span></div>
    </div>

    <div className="safety-warning" role="note">
      <AlertTriangle size={21} />
      <p><strong>This is community assistance, not emergency dispatch.</strong> It cannot guarantee that anybody sees or responds. If you are in danger or considering harming yourself, contact official emergency services or someone you trust immediately.</p>
    </div>

    <div className="safety-workspace">
      <section className="safety-main-card" aria-labelledby="safety-card-heading">
        <div className="safety-card-label"><span>01 / Your request</span><ShieldCheck size={18}/></div>
        {sharing ? <div className="safety-active" aria-live="polite">
          <div className="safety-live-pill"><span className="safety-pulse" /> {cancelPending ? "Cancellation pending" : "Active request"}</div>
          <h2 id="safety-card-heading">{cancelPending ? "Location updates have stopped on this browser." : "Your safety request is visible nearby."}</h2>
          <p>{cancelPending ? "We have not confirmed removal from the server. Your last approximate area may remain visible until the server responds or the 15-minute period ends." : "Keep RescueNet open and allow location access to continue updating your position."}</p>
          <div className="safety-countdown"><Countdown deadline={active.expiresAtMillis}/><span>time remaining</span></div>
          <div className="safety-tracking-state">
            {tracking === "LIVE" ? <Signal size={19}/> : <SignalZero size={19}/>}
            <span>{tracking === "LIVE" ? "Location synced with server" :
              tracking === "ACQUIRING" ? "Finding GPS…" :
              tracking === "SYNC_FAILED" ? "Connection interrupted; location may be out of date" :
              tracking === "STALE" ? "GPS signal is stale; keep this page open" :
              "Waiting for location updates"}</span>
          </div>
          {active.updatedAtMillis && <p className="safety-updated">Last position confirmed at {new Date(active.updatedAtMillis).toLocaleTimeString()}</p>}
          {cancelPending ? <button className="button safety-stop-button" onClick={cancel} disabled={loading}>
            <StopCircle size={20}/>{loading ? "Retrying removal…" : "Retry server cancellation"}
          </button> : !confirmStop ? <button className="button safety-stop-button" onClick={() => setConfirmStop(true)} disabled={loading}>
            <StopCircle size={20}/> Stop sharing and remove request
          </button> : <div className="safety-cancel-confirm">
            <p>End this safety request now? Nearby users will lose access to the moving area and its in-app notifications will be removed.</p>
            <div><button className="button safety-stop-button" onClick={cancel} disabled={loading}>{loading ? "Stopping…" : "Yes, stop sharing"}</button>
              <button className="button button-outline" onClick={() => setConfirmStop(false)}>Keep sharing</button></div>
          </div>}
        </div> : <form onSubmit={begin} className="safety-form">
          <h2 id="safety-card-heading">What kind of help do you need?</h2>
          <p>Choose one. This reason stays private; nearby people only see that someone needs help.</p>
          <div className="safety-help-options" role="radiogroup" aria-label="Reason for requesting help">
            {HELP_TYPES.map((item) => <label key={item.id} className={"safety-help-option " + (category === item.id ? "selected" : "")}>
              <input type="radio" name="safety-category" value={item.id} checked={category === item.id}
                onChange={() => setCategory(item.id)} />
              <span className="safety-radio" aria-hidden="true">{category === item.id && <Check size={13}/>}</span>
              <span><strong>{item.heading}</strong><small>{item.detail}</small></span>
            </label>)}
          </div>
          <label className="safety-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)}/>
            <span>I understand that opted-in users within 1 km can see my approximate moving area for up to 15 minutes. My exact position is restricted to me and authorized admins. I can stop anytime.</span>
          </label>
          <button className="button safety-start-button" type="submit" disabled={!consent || loading}>
            <LocateFixed size={21}/>{loading ? "Getting location and saving…" : "Start People Safety alert"}<ArrowUpRight size={18}/>
          </button>
          <p className="safety-form-footnote"><Navigation size={15}/> High-accuracy location requires your browser's permission. Closing the app stops GPS updates.</p>
        </form>}
        {safetyError && <p className="safety-inline-error" role="alert">{safetyError}</p>}
        {notice && <p className="safety-inline-success" role="status">{notice}</p>}
      </section>

      <aside className="safety-side-card">
        <div className="safety-card-label"><span>02 / People nearby</span><UsersRound size={18}/></div>
        <h2>Someone may need a hand.</h2>
        <p>Requests are limited to 1 km from your current position. Public markers represent a broad area, not an exact address.</p>
        {nearbyError && <div className="safety-view-block" role="status"><MapPin size={19}/><p>{nearbyError}</p>
          <button className="button button-outline" onClick={enableNearby} disabled={enabling}>
            <Crosshair size={17}/>{enabling ? "Checking location…" : "Enable nearby requests"}
          </button></div>}
        {!nearbyError && visible.length === 0 && <div className="safety-empty"><HeartHandshake size={31}/>
          <strong>No active help requests within 1 km.</strong><span>We'll check every 10 seconds while this page is open.</span></div>}
        {!nearbyError && visible.length > 0 && <>
          <div className="safety-map" role="region" aria-label="Approximate areas of nearby safety requests">
            <MapContainer center={firstPosition} zoom={14} scrollWheelZoom={false} className="safety-leaflet-map">
              <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
              <MoveToAlert position={firstPosition}/>
              {visible.map((item) => <Circle key={item.id} center={[item.latitude, item.longitude]}
                radius={Math.max(250, item.accuracyMeters)} pathOptions={{ color: "#f16a69", fillColor: "#f16a69", fillOpacity: 0.19, weight: 2 }}>
                <Tooltip>A person nearby has requested assistance — approximate area</Tooltip>
              </Circle>)}
            </MapContainer>
          </div>
          <div className="safety-nearby-count"><span className="safety-pulse"/><strong>{visible.length} active {visible.length === 1 ? "request" : "requests"}</strong><span>Approximate area only</span></div>
          {visible.map((item) => <div className="safety-nearby-row" key={item.id}>
            <CircleHelp size={19}/><div><strong>Someone nearby needs help</strong>
              <span>Area refreshed {new Date(item.updatedAtMillis).toLocaleTimeString()} · <Countdown deadline={item.expiresAtMillis}/> left</span></div>
          </div>)}
        </>}
        <div className="safety-privacy-note"><ShieldCheck size={19}/><p>Safety reasons and precise locations aren't shared publicly. Community assistance is voluntary; approach safely and use official services for immediate danger.</p></div>
        <Link className="safety-sos-link" to="/sos">Need a demo SOS instead? <ArrowUpRight size={17}/></Link>
      </aside>
    </div>
  </main>;
}
