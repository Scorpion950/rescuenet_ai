import { useCallback, useEffect, useState } from "react";
import { Circle, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import { Clock3, LocateFixed, LockKeyhole, RadioTower, ShieldAlert, UsersRound } from "lucide-react";
import { apiFetch } from "../../services/api";

const REASONS = {
  FOLLOWED: "Being followed", THREAT: "Feeling threatened", MEDICAL: "Medical help",
  EMOTIONAL: "Emotional support", OTHER: "Other / undisclosed",
};

export default function AdminSafety() {
  const [alerts, setAlerts] = useState([]);
  const [error, setError] = useState("");
  const [fetchedAt, setFetchedAt] = useState(null);
  const refresh = useCallback(async () => {
    try {
      const response = await apiFetch("/safety-alerts/admin");
      setAlerts((response.alerts || []).filter((item) => item.expiresAtMillis > Date.now()));
      setFetchedAt(Date.now());
      setError("");
    } catch (issue) { setError(issue.message || "Cannot load active requests."); }
  }, []);
  useEffect(() => {
    const initial = window.setTimeout(refresh, 0);
    const timer = window.setInterval(refresh, 10000);
    const onFocus = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onFocus);
    return () => { window.clearInterval(timer); window.clearTimeout(initial); document.removeEventListener("visibilitychange", onFocus); };
  }, [refresh]);

  return <main className="portal-content safety-admin-page">
    <div className="portal-section-heading">
      <div><p className="section-label"><RadioTower size={15}/> Restricted operations / personal safety</p>
        <h1>People Safety</h1>
        <p>Active 15-minute community assistance requests. Exact location data is sensitive.</p>
      </div>
      <span className="portal-live-tag"><span/> 10-second refresh</span>
    </div>
    <div className="safety-admin-restricted" role="note"><LockKeyhole size={21}/>
      <p><strong>Restricted position data.</strong> Do not broadcast, screenshot, or share these coordinates. Requests are not connected to official dispatch. Encourage direct emergency contact if needed.</p>
    </div>
    {error && <p className="portal-error" role="alert">{error}</p>}
    <div className="safety-admin-summary"><div><UsersRound size={21}/><span>Active requests</span><strong>{alerts.length}</strong></div>
      <div><Clock3 size={21}/><span>Last checked</span><strong>{fetchedAt ? new Date(fetchedAt).toLocaleTimeString() : "Loading…"}</strong></div></div>
    <div className="safety-admin-grid">
      <section className="safety-admin-list"><h2><ShieldAlert size={19}/> Live requests</h2>
        {alerts.length === 0 && <div className="safety-admin-empty">No active People Safety alerts. Requests disappear after 15 minutes or when cancelled.</div>}
        {alerts.map((item) => <div className="safety-admin-item" key={item.id}>
          <span className="safety-pulse"/><div><strong>{REASONS[item.category] || "Safety request"}</strong>
            <small>Updated {new Date(item.updatedAtMillis).toLocaleTimeString()} · Ends {new Date(item.expiresAtMillis).toLocaleTimeString()}</small>
            <small>Location: {item.latitude.toFixed(5)}, {item.longitude.toFixed(5)} (restricted)</small></div>
        </div>)}
      </section>
      <section className="safety-admin-map-panel"><h2><LocateFixed size={19}/> Restricted location view</h2>
        {alerts.length ? <div className="safety-map safety-admin-map"><MapContainer
          center={[alerts[0].latitude, alerts[0].longitude]} zoom={13} scrollWheelZoom={false} className="safety-leaflet-map">
          <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
          {alerts.map((item) => <Circle key={item.id} center={[item.latitude, item.longitude]} radius={20}
            pathOptions={{ color: "#ff776f", fillColor: "#ff776f", fillOpacity: 0.58, weight: 2 }}>
            <Tooltip>{REASONS[item.category] || "Safety request"} · Exact position</Tooltip>
          </Circle>)}
        </MapContainer></div> : <div className="safety-admin-empty">Map activates when a request is active.</div>}
      </section>
    </div>
  </main>;
}
