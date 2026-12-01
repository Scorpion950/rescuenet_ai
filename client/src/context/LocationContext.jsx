/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const LocationContext = createContext(null);

function retainMeaningfulPosition(previous, next) {
  // Prevent GPS jitter from restarting network subscriptions every few seconds.
  if (previous && Math.abs(previous[0] - next[0]) < 0.0002 &&
    Math.abs(previous[1] - next[1]) < 0.0002) return previous;
  return next;
}

export function LocationProvider({ children }) {
  const [userLocation, setUserLocation] = useState(null);
  const [error, setError] = useState(null);
  const [isTracking, setIsTracking] = useState(false);
  const watchRef = useRef(null);

  const requestLocation = useCallback(({ watch = false } = {}) => new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      const failure = new Error("Location is not supported by this browser.");
      setError(failure.message);
      reject(failure);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const coordinates = [position.coords.latitude, position.coords.longitude];
        setUserLocation((previous) => retainMeaningfulPosition(previous, coordinates));
        setError(null);
        if (watch && watchRef.current === null) {
          watchRef.current = navigator.geolocation.watchPosition(
            (next) => {
              setUserLocation((previous) => retainMeaningfulPosition(previous, [
                next.coords.latitude, next.coords.longitude,
              ]));
              setError(null);
            },
            (issue) => setError(issue.message),
            { enableHighAccuracy: false, maximumAge: 60000, timeout: 20000 }
          );
          setIsTracking(true);
        }
        resolve(coordinates);
      },
      (issue) => {
        setError(issue.message);
        reject(issue);
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 }
    );
  }), []);

  const stopTracking = useCallback(() => {
    if (watchRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    }
    setIsTracking(false);
    setUserLocation(null);
  }, []);

  useEffect(() => () => {
    if (watchRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchRef.current);
    }
  }, []);

  return (
    <LocationContext.Provider value={{
      userLocation, error, isTracking, requestLocation, stopTracking,
    }}>
      {children}
    </LocationContext.Provider>
  );
}

export function useLocation() {
  const value = useContext(LocationContext);
  if (!value) throw new Error("useLocation requires LocationProvider.");
  return value;
}
