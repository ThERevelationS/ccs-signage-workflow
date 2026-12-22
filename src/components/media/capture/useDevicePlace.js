import { useCallback, useEffect, useRef, useState } from "react";

const FRESH_MS = 2 * 60_000;

// Where the device is while the camera is open. A photo only gets a location
// the device reported in the last couple of minutes; otherwise it has none.
export function useDevicePlace(enabled) {
  const latest = useRef(null);
  const [found, setFound] = useState(false);
  useEffect(() => {
    if (!enabled || !navigator.geolocation) return undefined;
    const watch = navigator.geolocation.watchPosition(({ coords, timestamp }) => {
      latest.current = { at: timestamp, gps: { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy, source: "device" } };
      setFound(true);
    }, () => setFound(false), { enableHighAccuracy: true, maximumAge: 30_000 });
    return () => navigator.geolocation.clearWatch(watch);
  }, [enabled]);
  const read = useCallback(() => (latest.current && Date.now() - latest.current.at < FRESH_MS ? latest.current.gps : undefined), []);
  return { found, read };
}