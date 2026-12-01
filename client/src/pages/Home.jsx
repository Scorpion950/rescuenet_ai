import { Link } from "react-router-dom";
import {
  ArrowRight, ArrowUpRight, BellRing, ClipboardList, Crosshair,
  MapPin, RadioTower, ShieldAlert, ShieldCheck, Siren,
} from "lucide-react";
import useNearbyAlerts from "../hooks/useNearbyAlerts";
import { useLocation } from "../context/LocationContext";
import PlanetIntro from "../components/PlanetIntro";

const steps = [
  { icon: ClipboardList, title: "Report what happened", copy: "Share the location, a short description, and photos or videos." },
  { icon: Crosshair, title: "See the area at risk", copy: "Incidents appear on a shared map with clear severity indicators." },
  { icon: BellRing, title: "Keep people informed", copy: "Opted-in users near an incident can receive timely local alerts." },
];

export default function Home() {
  const nearby = useNearbyAlerts();
  const { userLocation, requestLocation } = useLocation();
  return (
    <main className="home-page">
      <PlanetIntro />
      <section className="hero-section content-width">
        <div className="hero-copy">
          <div className="operational-note">
            <span className="note-indicator" />
            Reports close to where you are
          </div>
          <h1>Something happened nearby. Know where.</h1>
          <p className="hero-lead">
            A shared view of incidents within 5 km of your position.
            See what people have reported, or add a firsthand account when you witness an event.
          </p>
          <div className="hero-actions">
            <Link to="/report" className="button button-primary">
              <ClipboardList size={19} /> Report an incident <ArrowRight size={18} />
            </Link>
            <Link to="/livemap" className="button button-outline">
              <MapPin size={19} /> Explore the live map
            </Link>
          </div>
          <div className="hero-trust">
            <ShieldCheck size={19} />
            <p>Community reports are unverified until reviewed. RescueNet is a
              demonstration, not a replacement for official emergency services.</p>
          </div>
        </div>
        <div className="situation-panel" aria-label="Illustrative incident monitoring interface">
          <div className="situation-heading">
            <span><RadioTower size={18} /> Local signal preview</span>
            <span className="simulation-tag">Not a live map</span>
          </div>
          <div className="map-art" aria-hidden="true">
            <div className="map-road road-one" />
            <div className="map-road road-two" />
            <div className="map-road road-three" />
            <div className="map-road road-four" />
            <div className="map-ring ring-out" />
            <div className="map-ring ring-in" />
            <span className="map-signal"><Siren size={19} /></span>
            <span className="map-safe safe-one" />
            <span className="map-safe safe-two" />
            <span className="map-safe safe-three" />
            <span className="map-city city-one">5 KM VIEWING RADIUS</span>
            <span className="map-city city-two">REPORT POSITION</span>
          </div>
          <div className="situation-bottom">
            <div><span className="status-dot red" /> <strong>Incident point</strong><p>Submitted by a community member</p></div>
            <div><span className="status-dot teal" /> <strong>Viewing radius</strong><p>5 km around your GPS position</p></div>
          </div>
        </div>
      </section>

      <section className="local-alerts-section content-width" aria-label="Nearby incidents">
        <div className="section-split">
          <div>
            <p className="section-label">In your area</p>
            <h2>Nearby incident alerts</h2>
          </div>
          {!userLocation && (
            <button className="button button-outline" onClick={() => requestLocation().catch(() => {})}>
              <Crosshair size={17} /> Check my area
            </button>
          )}
        </div>
        {nearby.length > 0 ? (
          <div className="nearby-list">
            {nearby.slice(0, 3).map((item) => (
              <Link className="nearby-row" key={item.id} to="/livemap">
                <span className={"severity-marker severity-" + String(item.severity || "UNASSESSED").toLowerCase()} />
                <span><strong>{item.type}</strong><small>{item.location || "Location on map"}</small></span>
                <span className="nearby-status">{item.status || "PENDING"}</span>
                <ArrowUpRight size={18} />
              </Link>
            ))}
          </div>
        ) : (
          <div className="nearby-empty">
            <ShieldCheck size={22} />
            <span>{userLocation ? "No active reports within 5 km of your location." :
              "Check your area to see incidents within a 5 km radius."}</span>
          </div>
        )}
      </section>

      <section className="workflow-section content-width">
        <div className="section-intro">
          <p className="section-label">From the street to the map</p>
          <h2>Useful information, without the noise.</h2>
          <p>A report is a starting point, not a verified emergency bulletin.</p>
        </div>
        <ol className="workflow-rail">
          {steps.map((step, index) => (
            <li className="workflow-line" key={step.title}>
              <span className="workflow-number">0{index + 1}</span>
              <div><h3>{step.title}</h3><p>{step.copy}</p></div>
              <step.icon size={23} strokeWidth={1.7} aria-hidden="true" />
            </li>
          ))}
        </ol>
      </section>

      <section className="sos-ribbon content-width">
        <div className="sos-icon"><ShieldAlert size={28} /></div>
        <div>
          <h2>Need urgent help?</h2>
          <p>Send a demonstration SOS request to the responder dashboard.
            For a real emergency, call your local emergency number immediately.</p>
        </div>
        <Link to="/sos" className="button button-danger">Open SOS <ArrowRight size={18} /></Link>
      </section>
      <section className="safety-home-ribbon content-width">
        <div className="safety-home-number" aria-hidden="true">01<span> / 15</span></div>
        <div>
          <p className="section-label">Community assistance · 1 km</p>
          <h2>Feel unsafe? Ask people nearby for help.</h2>
          <p>Start a private 15-minute safety request. Opted-in neighbors can see an approximate moving area, never your exact address. Stop sharing at any time.</p>
        </div>
        <Link to="/safety" className="button button-outline">People Safety <ArrowRight size={18} /></Link>
      </section>
    </main>
  );
}
