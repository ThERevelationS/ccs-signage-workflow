import React, { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/EmailGate";
import { loadGoogleMaps } from "./googleMapsLoader";
import { subscribeGoogleMapsAuthFailure } from "./googleMapsAuthFailure";
import { MapPin, Loader2, ExternalLink } from "lucide-react";

/**
 * Interactive Street View — a real movable panorama (drag to look around,
 * scroll to zoom, click the road arrows to move). Uses the Google Maps JS API
 * the permitting maps already load, so no extra key handling.
 *
 * Chain: geocode the address once (module-level cache) → nearest pano within
 * 75m → StreetViewPanorama. Any failure degrades to the caller's fallback
 * (the static server-proxied image), never a blank box.
 */
const geoCache = new Map();

export default function InteractiveStreetView({ address, className = "", fallback = null }) {
  const { sessionToken } = useAuth();
  const hostRef = useRef(null);
  const panoRef = useRef(null);
  const seqRef = useRef(0);
  const [state, setState] = useState({ status: "loading" });
  const addr = String(address || "").trim();

  useEffect(() => {
    const seq = ++seqRef.current;
    if (addr.length < 8) { setState({ status: "idle" }); return; }
    let cancelled = false;
    setState({ status: "loading" });

    const unsubscribe = subscribeGoogleMapsAuthFailure(() => {
      if (!cancelled) setState({ status: "error" });
    });

    (async () => {
      try {
        const maps = await loadGoogleMaps(sessionToken);
        if (cancelled || seqRef.current !== seq) return;

        if (!geoCache.has(addr)) {
          const geo = await new Promise((resolve, reject) => {
            new maps.Geocoder().geocode({ address: addr }, (results, status) => {
              if (status === "OK" && results?.[0]) resolve(results[0].geometry.location);
              else reject(new Error(status || "geocode failed"));
            });
          });
          geoCache.set(addr, { lat: geo.lat(), lng: geo.lng() });
        }
        const loc = geoCache.get(addr);
        if (cancelled || seqRef.current !== seq) return;

        const panoData = await new Promise((resolve, reject) => {
          new maps.StreetViewService().getPanorama(
            { location: loc, radius: 75, preference: "nearest", source: "outdoor" },
            (data, status) => {
              if (status === "OK" && data?.location?.pano) resolve(data);
              else reject(new Error(status || "no pano"));
            }
          );
        });
        if (cancelled || seqRef.current !== seq || !hostRef.current) return;

        panoRef.current = new maps.StreetViewPanorama(hostRef.current, {
          pano: panoData.location.pano,
          pov: { heading: 0, pitch: 0 },
          zoom: 0,
          addressControl: false,
          fullscreenControl: true,
          motionTrackingControl: false,
          panControl: true,
          zoomControl: true,
        });
        // Aim the camera at the job site rather than along the road.
        try {
          const panoLatLng = panoData.location.latLng;
          if (panoLatLng) {
            const heading = maps.geometry?.spherical?.computeHeading
              ? maps.geometry.spherical.computeHeading(panoLatLng, loc)
              : null;
            if (Number.isFinite(heading)) panoRef.current.setPov({ heading, pitch: 0 });
          }
        } catch {}
        setState({ status: "ok" });
      } catch {
        if (!cancelled && seqRef.current === seq) setState({ status: "error" });
      }
    })();

    return () => {
      cancelled = true;
      if (typeof unsubscribe === "function") unsubscribe();
      panoRef.current = null;
    };
  }, [addr, sessionToken]);

  if (state.status === "idle") return null;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`;

  if (state.status === "error") {
    return fallback || (
      <div className={`flex items-center gap-1.5 text-[11px] text-slate-400 mt-1 ${className}`}>
        <MapPin className="w-3 h-3" /> Street View unavailable
        <a href={mapsUrl} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-0.5">
          Maps <ExternalLink className="w-2.5 h-2.5" />
        </a>
      </div>
    );
  }

  return (
    <div className={`relative rounded-md overflow-hidden border border-slate-200 ${className}`}>
      {state.status === "loading" && (
        <div className="absolute inset-0 z-10 flex items-center justify-center gap-1.5 text-[11px] text-slate-500 bg-slate-100">
          <Loader2 className="w-3 h-3 animate-spin" /> Loading Street View…
        </div>
      )}
      <div ref={hostRef} className="w-full h-full min-h-[8rem]" />
    </div>
  );
}
