import { Link } from "react-router-dom";
import { ArrowLeft, Compass, MapPinned } from "lucide-react";
import BrandMark from "../components/BrandMark";

export default function NotFound() {
  return <main className="error-page">
    <div className="error-globe" aria-hidden="true" />
    <section className="error-content">
      <div className="error-brand"><BrandMark size={51} /> RescueNet <span>AI</span></div>
      <p className="section-label"><Compass size={17} /> Lost signal</p>
      <h1>We've lost this coordinate.</h1>
      <p className="error-code">404 / ROUTE NOT FOUND</p>
      <p>The page you requested isn't available. Your reports and alerts haven't been changed.</p>
      <div className="error-actions">
        <Link to="/" className="button button-primary"><ArrowLeft size={17} /> Return to overview</Link>
        <Link to="/livemap" className="button button-outline"><MapPinned size={17} /> Open local map</Link>
      </div>
    </section>
  </main>;
}
