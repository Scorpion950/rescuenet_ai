import { useEffect, useState } from "react";
import BrandMark from "./BrandMark";

const INTRO_KEY = "rescuenet:cinematic-intro-seen";

export default function PlanetIntro() {
  const [visible, setVisible] = useState(() => {
    try {
      return !sessionStorage.getItem(INTRO_KEY) &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch { return false; }
  });

  useEffect(() => {
    if (!visible) return undefined;
    const finish = () => {
      try { sessionStorage.setItem(INTRO_KEY, "1"); } catch { /* okay */ }
      setVisible(false);
    };
    const timer = window.setTimeout(finish, 3000);
    const onKey = (event) => {
      if (["Escape", "Enter", " "].includes(event.key)) finish();
    };
    window.addEventListener("keydown", onKey);
    return () => { window.clearTimeout(timer); window.removeEventListener("keydown", onKey); };
  }, [visible]);

  if (!visible) return null;
  return <div className="planet-intro" role="button" tabIndex={0}
    aria-label="RescueNet AI introduction. Click anywhere or press Enter to continue."
    onClick={() => {
      try { sessionStorage.setItem(INTRO_KEY, "1"); } catch { /* okay */ }
      setVisible(false);
    }}>
    <div className="planet-intro-earth" />
    <div className="planet-intro-copy">
      <BrandMark size={66} />
      <strong>RescueNet <span>AI</span></strong>
      <p>Know sooner. Respond better.</p>
    </div>
    <small>Click anywhere to continue</small>
  </div>;
}
