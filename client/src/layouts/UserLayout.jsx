import { Outlet, Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import AuthStatusNotice from "../components/AuthStatusNotice";
import BrandMark from "../components/BrandMark";

export default function UserLayout() {
  return (
    <div className="site-shell">
      <Navbar />
      <AuthStatusNotice />
      <Outlet />
      <footer className="site-footer">
        <div className="content-width footer-inner">
          <Link to="/" className="footer-brand"><BrandMark size={28} /> RescueNet AI</Link>
          <span>Community awareness • Demonstration platform</span>
          <div>
            <Link to="/livemap">Live map</Link>
            <Link to="/responder">Responder portal</Link>
            <Link to="/admin-access">Admin</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
