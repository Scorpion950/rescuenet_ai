import { useEffect, useMemo, useState } from "react";
import {
  Circle, MapContainer, Marker, Popup, TileLayer, useMap,
} from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import { collection, onSnapshot } from "firebase/firestore";
import L from "leaflet";
import {
  Crosshair, Layers3, MapPinned, Search, ShieldAlert, SlidersHorizontal, Maximize2, Minimize2, RefreshCw,
} from "lucide-react";
import { useAuth0 } from "@auth0/auth0-react";
import toast from "react-hot-toast";
import MapPopup from "../components/MapPopup";
import { apiFetch, publicApi } from "../services/api";
import { db } from "../firebase";
import { useLocation } from "../context/LocationContext";
import { useCivilianSession } from "../context/CivilianSessionContext";
import { activeUntil, validPosition, isWithinKm } from "../utils/incidentVisibility";

const ZONES = {
  CRITICAL: { color: "#c92f35", radius: 1000, fillOpacity: 0.2 },
  HIGH: { color: "#e47730", radius: 500, fillOpacity: 0.16 },
  MEDIUM: { color: "#d7a038", radius: 250, fillOpacity: 0.13 },
  LOW: { color: "#408875", radius: 250, fillOpacity: 0.13 },
  UNASSESSED: { color: "#64748b", radius: 250, fillOpacity: 0.1 },
};
const ACTIVE = new Set(["PENDING", "VERIFIED", "VERIFIED & LIVE", "NOT SURE",
  "DEPLOYED", "IN_PROGRESS", "NEEDS_REVIEW"]);
const markerIcons = Object.fromEntries(Object.entries(ZONES).map(([severity, config]) => [
  severity,
  L.divIcon({
    className: "incident-map-pin",
    html: '<div class="map-pin-dot" style="background:' + config.color + '"></div>',
    iconSize: [26, 26], iconAnchor: [13, 13],
  }),
]));

function MapFocus({ point }) {
  const map = useMap();
  useEffect(() => {
    if (point) map.flyTo(point, 13, { duration: 0.8 });
  }, [point, map]);
  return null;
}

function MapResize({ expanded }) {
  const map = useMap();
  useEffect(() => {
    const id = window.setTimeout(() => map.invalidateSize(), 100);
    return () => clearTimeout(id);
  }, [expanded, map]);
  return null;
}

export default function LiveMap({ isAdmin = false }) {
  const { userLocation, requestLocation } = useLocation();
  const { loginWithRedirect } = useAuth0();
  const session = useCivilianSession();
  const [reports, setReports] = useState([]);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("ALL");
  const [showZones, setShowZones] = useState(true);
  const [focus, setFocus] = useState(null);
  // Fullscreen is a user choice on both desktop and mobile.
  const [expanded, setExpanded] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [areaSummary, setAreaSummary] = useState(null);
  const [searching, setSearching] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(Date.now()), 20000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isAdmin) return undefined;
    return onSnapshot(collection(db, "reports"), (snapshot) => {
      const next = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      setReports(next);
      setError("");
    }, () => setError("Admin incident feed is temporarily unavailable."));
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin || userLocation) return undefined;
    requestLocation({ watch: true }).catch(() => {
      setError("Allow location access to see incidents within 5 km. Your position is not shared publicly.");
    });
    return undefined;
  }, [isAdmin, userLocation, requestLocation]);

  useEffect(() => {
    if (isAdmin || !userLocation) return undefined;
    let cancelled = false;
    let loading = false;
    const load = async () => {
      if (loading || !navigator.onLine) return;
      loading = true;
      try {
        const result = await publicApi("/nearby-incidents", {
          latitude: userLocation[0], longitude: userLocation[1],
        });
        if (!cancelled) { setReports(result.incidents || []); setError(""); }
      } catch (issue) {
        if (!cancelled) setError(issue.message || "Could not refresh nearby incidents. Last results are still shown.");
      } finally {
        loading = false;
      }
    };
    load();
    const timer = setInterval(load, 20000);
    const onReturn = () => { if (document.visibilityState === "visible") load(); };
    window.addEventListener("online", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      cancelled = true; clearInterval(timer);
      window.removeEventListener("online", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [isAdmin, userLocation, refreshKey]);

  useEffect(() => {
    if (!expanded) return undefined;
    const onKey = (event) => { if (event.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  const visible = useMemo(() => reports.filter((report) =>
    validPosition(report) &&
    (isAdmin || isWithinKm(report, userLocation)) &&
    ACTIVE.has(report.status || "PENDING") &&
    (severity === "ALL" || (report.severity || "UNASSESSED") === severity) &&
    activeUntil(report) > currentTime
  ), [reports, severity, currentTime, userLocation, isAdmin]);

  async function searchArea(event) {
    event.preventDefault();
    if (query.trim().length < 3) {
      setAreaSummary({ error: "Enter at least 3 letters of a city or district." });
      return;
    }
    setSearching(true);
    try {
      // A city might be absent from an old report's reverse-geocoded label;
      // resolve its boundaries for a coordinate-based match as well.
      let boundingBox;
      try {
        const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&limit=1&q=" +
          encodeURIComponent(query.trim());
        const response = await fetch(url, { signal: AbortSignal.timeout(6500) });
        if (response.ok) {
          const [place] = await response.json();
          if (place?.boundingbox?.length === 4) boundingBox = place.boundingbox.map(Number);
        }
      } catch { /* Name-based search remains available during geocoder outages. */ }
      setAreaSummary(await publicApi("/incident-area-summary", {
        query: query.trim(), ...(boundingBox ? { boundingBox } : {}),
      }));
    }
    catch (issue) { setAreaSummary({ error: issue.message }); }
    finally { setSearching(false); }
  }

  async function vote(reportId, voteType) {
    if (!session.ready && !isAdmin) {
      toast("Sign in to verify an incident.");
      loginWithRedirect({ appState: { returnTo: "/livemap" } });
      return;
    }
    try {
      await apiFetch("/verify-incident", {
        method: "POST", body: { reportId, voteType },
      });
      toast.success("Your verification was recorded.");
    } catch (issue) {
      toast.error(issue.message || "Could not record verification.");
    }
  }

  async function locateMe() {
    try {
      const point = await requestLocation();
      setFocus(point);
    } catch (issue) {
      toast.error(issue.message || "Allow location access to center the map.");
    }
  }

  return (
    <main className={"live-map-page " + (isAdmin ? "admin-live-map" : "")}>
      <div className="map-page-header content-width">
        <div>
          <p className="section-label">Community incident monitor</p>
          <h1>Live incident map</h1>
          <p>{isAdmin ? "Authorized overview of all active community reports." :
            "Location-protected incident awareness — only reports within 5 km of your position are shown."}</p>
        </div>
        <span className="map-count"><span className="status-dot teal" /> {visible.length} active reports</span>
      </div>
      <div className={"map-workspace " + (expanded ? "map-expanded" : "")}>
        <aside className="map-sidebar">
          <div className="map-filter-heading"><SlidersHorizontal size={18} /><strong>Explore incidents</strong></div>
          <form className="map-search area-search-form" onSubmit={searchArea}>
            <Search size={18} />
            <input placeholder="Search city or district" aria-label="Search city or district"
              value={query} onChange={(event) => setQuery(event.target.value)} />
            <button type="submit" disabled={searching} aria-label="Search area">{searching ? "…" : "Go"}</button>
          </form>
          {areaSummary && <section className="area-summary" aria-live="polite">
            {areaSummary.error ? <p role="alert">{areaSummary.error}</p> : <>
              <strong>{areaSummary.count} active reports matching “{areaSummary.query}”</strong>
              <p>Area-wide totals only. Exact locations beyond 5 km remain hidden.</p>
              {areaSummary.searchMethod === "NAME_ONLY" && <small>Matched report location names; map-based area lookup was unavailable.</small>}
              <div>{Object.entries(areaSummary.severityCounts || {}).filter(([, value]) => value > 0)
                .map(([name, value]) => <span key={name}>{name}: {value}</span>)}</div>
              {areaSummary.capped && <small>Partial count: search volume exceeds the current query limit.</small>}
            </>}
          </section>}
          <label className="map-filter-label" htmlFor="map-severity">Severity</label>
          <select id="map-severity" className="map-select" value={severity}
            onChange={(event) => setSeverity(event.target.value)}>
            {["ALL", "CRITICAL", "HIGH", "MEDIUM", "LOW", "UNASSESSED"].map((value) => (
              <option key={value} value={value}>{value === "ALL" ? "All severities" : value}</option>
            ))}
          </select>
          <button type="button" className="map-toggle" onClick={() => setShowZones(!showZones)}
            aria-pressed={showZones}>
            <Layers3 size={18} /> Show severity zones
            <span className={"toggle-switch " + (showZones ? "is-on" : "")} />
          </button>
          <div className="map-sidebar-heading">{isAdmin ? "Active reports" : "Within 5 km"} <span>{visible.length}</span></div>
          <div className="map-report-list">
            {visible.length ? visible.slice(0, 80).map((report) => (
              <button key={report.id} className="map-report-card"
                onClick={() => setFocus([Number(report.latitude), Number(report.longitude)])}>
                <span className={"severity-marker severity-" + String(report.severity || "UNASSESSED").toLowerCase()} />
                <span><strong>{report.type || "Incident"}</strong>
                  <small>{report.location || "Location on map"}</small>
                  <em>{report.status || "PENDING"} • {report.severity || "UNASSESSED"}</em>
                </span>
              </button>
            )) : <p className="map-no-results">{!isAdmin && !userLocation ?
              "Share location to load your nearby map." : "No active reports in this 5 km area."}</p>}
          </div>
        </aside>
        <section className="map-surface" aria-label="Incident map">
          {error && <div className="map-error" role="alert"><ShieldAlert size={18} /> {error}
            {!isAdmin && userLocation && <button type="button" onClick={() => setRefreshKey((n) => n + 1)}>Retry</button>}
          </div>}
          <MapContainer center={userLocation || [20.5937, 78.9629]} zoom={userLocation ? 12 : 5}
            minZoom={3} maxZoom={18} scrollWheelZoom={true}
            className="map-leaflet">
            <TileLayer attribution='&copy; OpenStreetMap contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <MapFocus point={focus || (!isAdmin && userLocation ? userLocation : null)} />
            <MapResize expanded={expanded} />
            {!isAdmin && userLocation && <Circle center={userLocation} radius={5000}
              pathOptions={{ color: "#54c9d1", weight: 1.6, dashArray: "6 9", fillOpacity: 0.03 }} />}
            {userLocation && (
              <Marker position={userLocation}>
                <Popup>Your last shared location</Popup>
              </Marker>
            )}
            {showZones && visible.map((report) => {
              const zone = ZONES[report.severity] || ZONES.UNASSESSED;
              return <Circle key={"zone-" + report.id}
                center={[Number(report.latitude), Number(report.longitude)]}
                radius={zone.radius}
                pathOptions={{
                  color: zone.color, fillColor: zone.color,
                  fillOpacity: zone.fillOpacity, weight: 1.5,
                }} />;
            })}
            <MarkerClusterGroup chunkedLoading maxClusterRadius={55}>
              {visible.map((report) => (
                <Marker key={report.id}
                  position={[Number(report.latitude), Number(report.longitude)]}
                  icon={markerIcons[report.severity] || markerIcons.UNASSESSED}>
                  <Popup maxWidth={315} minWidth={260}>
                    <MapPopup report={report} verifyIncident={vote} />
                  </Popup>
                </Marker>
              ))}
            </MarkerClusterGroup>
          </MapContainer>
          <div className="map-controls">
            <button type="button" className="map-locate-button" onClick={locateMe}>
              <Crosshair size={18} /> My location
            </button>
            {!isAdmin && <button type="button" className="map-locate-button" onClick={() => setRefreshKey((n) => n + 1)}
              title="Refresh nearby reports" aria-label="Refresh nearby reports"><RefreshCw size={18} /> Refresh</button>}
            <div className="map-key">
              <MapPinned size={17} />
              <span><i className="key-dot key-red" /> Critical</span>
              <span><i className="key-dot key-orange" /> High</span>
              <span><i className="key-dot key-amber" /> Medium</span>
            </div>
          </div>
          <button type="button" className="map-expand-control" onClick={() => setExpanded(!expanded)}
            title={expanded ? "Exit full screen" : "Maximize map"} aria-label={expanded ? "Exit full screen" : "Maximize map"}>
            {expanded ? <><Minimize2 size={19} /> <span>Exit full screen</span></> : <><Maximize2 size={19} /> <span>Full screen</span></>}
          </button>
          <p className="map-caution">Severity circles are illustrative, not official evacuation perimeters.
            Nearby notification radius is 5 km.</p>
        </section>
      </div>
    </main>
  );
}
