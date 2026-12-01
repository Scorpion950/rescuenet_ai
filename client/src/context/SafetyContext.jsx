/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiFetch } from "../services/api";
import { useCivilianSession } from "./CivilianSessionContext";

const SafetyContext = createContext(null);
const PENDING_STOP_KEY = "rescuenet_safety_stop_pending";

function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (key) => {
    const value = Math.floor(Math.random() * 16);
    return (key === "x" ? value : (value & 3) | 8).toString(16);
  });
}

function getAccuratePosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This browser does not support GPS location."));
    navigator.geolocation.getCurrentPosition((position) => resolve({
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracyMeters: position.coords.accuracy,
    }), (error) => reject(new Error(error.code === 1 ?
      "Location permission is required. Allow RescueNet to use your position." :
      "Could not get a reliable GPS fix. Try again outdoors or near a window.")),
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 });
  });
}

export function SafetyProvider({ children }) {
  const { ready } = useCivilianSession();
  const [active, setActive] = useState(null);
  const [loading, setLoading] = useState(false);
  const [tracking, setTracking] = useState("OFF");
  const [cancelPending, setCancelPending] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(null);
  const stopIntent = useRef(false);

  const refresh = useCallback(async () => {
    if (!ready) return;
    try {
      const { alert } = await apiFetch("/safety-alerts/me");
      const pendingId = window.sessionStorage.getItem(PENDING_STOP_KEY);
      if (alert?.id && pendingId === alert.id) {
        stopIntent.current = true;
        setCancelPending(true);
        setActive(alert);
        try {
          await apiFetch("/safety-alerts/" + alert.id, { method: "DELETE" });
          window.sessionStorage.removeItem(PENDING_STOP_KEY);
          setActive(null);
          setCancelPending(false);
          stopIntent.current = false;
          setError("");
        } catch {
          setError("GPS sharing is paused here. Server cancellation is unconfirmed; retry below or reconnect.");
        }
        return;
      }
      if (!alert && pendingId) {
        window.sessionStorage.removeItem(PENDING_STOP_KEY);
        setCancelPending(false);
        stopIntent.current = false;
      }
      setActive(alert || null);
      setError("");
    } catch (issue) {
      setError(issue.message || "Could not check your active safety alert.");
    }
  }, [ready]);

  useEffect(() => {
    if (!ready) return undefined;
    const initial = window.setTimeout(refresh, 0);
    const timer = window.setInterval(refresh, 30000);
    const onReturn = () => { if (document.visibilityState === "visible") refresh(); };
    window.addEventListener("focus", onReturn);
    window.addEventListener("online", onReturn);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(initial);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("online", onReturn);
    };
  }, [ready, refresh]);

  useEffect(() => {
    if (ready) return undefined;
    const clear = window.setTimeout(() => {
      setActive(null);
      setTracking("OFF");
      setCancelPending(false);
      stopIntent.current = false;
      requestId.current = null;
    }, 0);
    return () => window.clearTimeout(clear);
  }, [ready]);

  useEffect(() => {
    if (!ready || cancelPending || !active?.id || active.expiresAtMillis <= Date.now()) return undefined;
    if (!navigator.geolocation) return undefined;
    let latest = null;
    let busy = false;
    let cancelled = false;
    const watchId = navigator.geolocation.watchPosition((position) => {
      latest = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracyMeters: position.coords.accuracy,
        observedAt: Date.now(),
      };
      setTracking("GPS_READY");
    }, () => setTracking("GPS_PAUSED"),
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 16000 });

    const transmit = async () => {
      if (busy || !latest || cancelled || stopIntent.current || !navigator.onLine ||
          Date.now() - latest.observedAt > 30000) {
        if (latest && Date.now() - latest.observedAt > 30000) setTracking("STALE");
        return;
      }
      if (Date.now() >= active.expiresAtMillis) { setActive(null); return; }
      busy = true;
      try {
        const result = await apiFetch("/safety-alerts/" + active.id + "/location", {
          method: "PUT", body: {
            latitude: latest.latitude, longitude: latest.longitude,
            accuracyMeters: latest.accuracyMeters,
          },
        });
        if (!cancelled) {
          setError("");
          setTracking("LIVE");
          setActive((current) => current?.id === active.id ?
            { ...current, updatedAtMillis: result.updatedAtMillis } : current);
        }
      } catch (issue) {
        if (issue.status === 404 || issue.status === 410) {
          if (!cancelled) setActive(null);
        } else if (!cancelled) {
          setTracking("SYNC_FAILED");
          setError("Location is not updating. Check your connection and keep this tab open.");
        }
      } finally { busy = false; }
    };
    const timer = window.setInterval(transmit, 12000);
    const expiry = window.setTimeout(() => {
      setActive(null);
      setTracking("EXPIRED");
    }, Math.max(0, active.expiresAtMillis - Date.now()));
    const acquire = window.setTimeout(() => setTracking("ACQUIRING"), 0);
    return () => {
      cancelled = true;
      navigator.geolocation.clearWatch(watchId);
      window.clearInterval(timer);
      window.clearTimeout(expiry);
      window.clearTimeout(acquire);
    };
  }, [ready, cancelPending, active?.id, active?.expiresAtMillis]);

  async function start(category) {
    stopIntent.current = false;
    setLoading(true);
    setError("");
    try {
      const position = await getAccuratePosition();
      if (!requestId.current) requestId.current = newId();
      const response = await apiFetch("/safety-alerts", {
        method: "POST", body: { ...position, category, clientRequestId: requestId.current },
      });
      requestId.current = null;
      setActive(response.alert);
      setCancelPending(false);
      return response;
    } catch (issue) {
      setError(issue.message || "Safety alert could not be started.");
      if (issue.status === 409) refresh();
      throw issue;
    } finally { setLoading(false); }
  }

  async function stop() {
    if (!active?.id) return;
    stopIntent.current = true;
    setCancelPending(true);
    setTracking("STOPPING");
    window.sessionStorage.setItem(PENDING_STOP_KEY, active.id);
    setLoading(true);
    setError("");
    try {
      await apiFetch("/safety-alerts/" + active.id, { method: "DELETE" });
      window.sessionStorage.removeItem(PENDING_STOP_KEY);
      setActive(null);
      setTracking("OFF");
      setCancelPending(false);
      stopIntent.current = false;
    } catch (issue) {
      if (issue.status === 404) {
        window.sessionStorage.removeItem(PENDING_STOP_KEY);
        setActive(null);
        setCancelPending(false);
        stopIntent.current = false;
        return;
      }
      setError("GPS updates stopped on this browser, but server removal isn't confirmed. Retry stopping or reconnect.");
      throw issue;
    } finally { setLoading(false); }
  }

  return <SafetyContext.Provider value={{ active, loading, cancelPending, tracking, error, start, stop, refresh }}>
    {children}
  </SafetyContext.Provider>;
}

export function useSafety() {
  const context = useContext(SafetyContext);
  if (!context) throw new Error("SafetyProvider is required.");
  return context;
}
