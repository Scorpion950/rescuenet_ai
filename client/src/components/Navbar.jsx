import { lazy, Suspense, useState } from "react";
import { NavLink, Link } from "react-router-dom";
import { useAuth0 } from "@auth0/auth0-react";
import { signOut } from "firebase/auth";
import { ArrowUpRight, LogOut, Menu, X } from "lucide-react";
import { auth } from "../firebase";
import { rememberDestination } from "../utils/authNavigation";
import BrandMark from "./BrandMark";
import { useSafety } from "../context/SafetyContext";

// Defer Firebase Messaging and notification subscriptions until signed in.
const NotificationCenter = lazy(() => import("./NotificationCenter"));

const links = [
  { to: "/", label: "Overview", end: true },
  { to: "/livemap", label: "Live map" },
  { to: "/report", label: "Report incident" },
  { to: "/sos", label: "Emergency SOS", emergency: true },
  { to: "/safety", label: "People Safety" },
];

export default function Navbar() {
  const { active } = useSafety();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loginError, setLoginError] = useState("");
  const { isAuthenticated, isLoading, loginWithRedirect, logout, user } = useAuth0();
  const handleLogout = async () => {
    await signOut(auth);
    logout({ logoutParams: { returnTo: window.location.origin } });
  };
  return (
    <header className="site-header">
      {loginError && <div role="alert" className="auth-nav-error">{loginError}</div>}
      <div className="header-inner">
        <Link to="/" className="brand" aria-label="RescueNet AI home" onClick={() => setMobileOpen(false)}>
          <span className="brand-mark"><BrandMark size={40} /></span>
          <span>RescueNet<span className="brand-ai">AI</span></span>
        </Link>
        <div className="header-links">
          <nav className="desktop-nav" aria-label="Main navigation">
            {links.map((link) => (
              <NavLink key={link.to} to={link.to} end={link.end}
                className={({ isActive }) => [
                  "nav-link", isActive ? "is-active" : "", link.emergency ? "nav-emergency" : "",
                ].join(" ")}>
                {link.label}
              </NavLink>
            ))}
          </nav>
          <span className="header-divider" aria-hidden="true" />
          {!isLoading && isAuthenticated && <Suspense fallback={null}><NotificationCenter /></Suspense>}
          {!isLoading && (isAuthenticated ? (
            <button className="header-account" title={"Signed in as " + (user?.name || "civilian")}
              onClick={handleLogout}>
              <LogOut size={17} /><span>Log out</span>
            </button>
          ) : (
            <button className="header-account sign-in" onClick={() => {
              setLoginError("");
              const returnTo = rememberDestination(window.location.pathname);
              loginWithRedirect({ appState: { returnTo } }).catch((error) => {
                console.error("Could not start Auth0 login:", error);
                setLoginError(error.message || "Sign-in could not start. Please try again.");
              });
            }}>
              Sign in
            </button>
          ))}
          <button className="mobile-menu-button" aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen} aria-controls="mobile-navigation" onClick={() => setMobileOpen(!mobileOpen)}>
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>
      {active && (
        <Link className="safety-global-banner" to="/safety" role="status">
          Your People Safety alert is active — keep this tab open to share movement. Manage or stop sharing <ArrowUpRight size={17} />
        </Link>
      )}
      {mobileOpen && (
        <nav id="mobile-navigation" className="mobile-nav" aria-label="Mobile navigation">
          {links.map((link) => (
            <NavLink key={link.to} end={link.end} to={link.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => "mobile-nav-link " + (isActive ? "is-active" : "")}>
              {link.label}
            </NavLink>
          ))}
        </nav>
      )}
    </header>
  );
}
