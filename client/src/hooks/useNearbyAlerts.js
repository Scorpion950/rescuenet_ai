import { useEffect, useState } from "react";
import { useLocation } from "../context/LocationContext";
import { publicApi } from "../services/api";
import { isWithinKm } from "../utils/incidentVisibility";

export default function useNearbyAlerts() {
  const { userLocation } = useLocation();
  const [nearbyAlerts, setNearbyAlerts] = useState([]);
  useEffect(() => {
    if (!userLocation) {
      return;
    }
    let cancelled = false;
    let loading = false;
    const load = async () => {
      if (loading || !navigator.onLine) return;
      loading = true;
      try {
        const response = await publicApi("/nearby-incidents", {
          latitude: userLocation[0], longitude: userLocation[1],
        });
        if (!cancelled) setNearbyAlerts(response.incidents || []);
      } catch { /* Preserve the last known good feed on a transient failure. */ }
      finally { loading = false; }
    };
    load();
    const timer = setInterval(load, 60000);
    const onReturn = () => { if (document.visibilityState === "visible") load(); };
    window.addEventListener("online", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("online", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [userLocation]);
  return userLocation ? nearbyAlerts.filter((incident) => isWithinKm(incident, userLocation)) : [];
}
