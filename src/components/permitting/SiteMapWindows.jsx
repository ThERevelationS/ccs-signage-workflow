import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/EmailGate";
import { loadGoogleMaps } from "./googleMapsLoader";
import { subscribeGoogleMapsAuthFailure } from "./googleMapsAuthFailure";
import InteractiveStreetView from "./InteractiveStreetView";
import { ExternalLink, Loader2, MapPin } from "lucide-react";

/**
 * Square, fully interactive site windows: a live satellite map and a live
 * Street View panorama. Both are movable/zoomable Google maps — the map is a
 * real Map instance (type switch, zoom, drag, marker) and Street View is a
 * real panorama. Any failure degrades to a keyless interactive embed or the
 * static street-view image, never a blank square.
 */
const geoCache = new Map();

const Window = ({ title, href, children }) => (
  <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
    <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-2.5 py-1.5">
      <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-slate-600">{title}</span>
      {href && (
        <a href={href} target="_blank" rel="noreferrer"
          className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-medium text-slate-500 hover:text-slate-800">
          Open <ExternalLink className="h-2.5 w-2.5" />
        </a>
      )}
    </div>
    <div className="relative aspect-square w-full overflow-hidden bg-slate-100">{children}</div>
  </div>
);

function InteractiveSiteMap({ address }) {
  const { sessionToken } = useAuth();
  const hostRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let observer = null;
    setFailed(false);
    setLoading(true);
    const unsubscribe = subscribeGoogleMapsAuthFailure(() => { if (!cancelled) { setFailed(true); setLoading(false); } });

    (async () => {
      try {
        const maps = await loadGoogleMaps(sessionToken);
        if (cancelled || !hostRef.current) return;
        if (!geoCache.has(address)) {
          const point = await new Promise((resolve, reject) => {
            new maps.Geocoder().geocode({ address }, (results, status) => {
              if (status === "OK" && results?.[0]) resolve(results[0].geometry.location);
              else reject(new Error(status || "geocode failed"));
            });
          });
          geoCache.set(address, { lat: point.lat(), lng: point.lng() });
        }
        const center = geoCache.get(address);
        if (cancelled || !hostRef.current) return;
        const map = new maps.Map(hostRef.current, {
          center,
          zoom: 18,
          mapTypeId: "hybrid",
          mapTypeControl: true,
          mapTypeControlOptions: {
            position: maps.ControlPosition.TOP_LEFT,
            style: maps.MapTypeControlStyle.HORIZONTAL_BAR,
          },
          streetViewControl: true,
          fullscreenControl: true,
          zoomControl: true,
          gestureHandling: "greedy",
          clickableIcons: true,
        });
        new maps.Marker({ position: center, map, title: address });
        if (typeof ResizeObserver !== "undefined" && hostRef.current) {
          observer = new ResizeObserver(() => maps.event.trigger(map, "resize"));
          observer.observe(hostRef.current);
        }
        setLoading(false);
      } catch {
        if (!cancelled) { setFailed(true); setLoading(false); }
      }
    })();

    return () => {
      cancelled = true;
      if (typeof unsubscribe === "function") unsubscribe();
      observer?.disconnect();
      if (hostRef.current) hostRef.current.innerHTML = "";
    };
  }, [address, sessionToken]);

  if (failed) {
    return (
      <iframe
        title="Job Site Satellite Map"
        className="h-full w-full border-0"
        src={`https://maps.google.com/maps?q=${encodeURIComponent(address)}&t=k&z=18&output=embed`}
        loading="lazy"
        referrerPolicy="no-referrer"
        allowFullScreen
      />
    );
  }

  return (
    <>
      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center gap-1.5 bg-slate-100 text-[11px] text-slate-500">
          <Loader2 className="h-3 w-3 animate-spin" /> Loading map…
        </div>
      )}
      <div ref={hostRef} className="h-full w-full" aria-label="Interactive satellite map" />
    </>
  );
}

export default function SiteMapWindows({ address }) {
  const [site, setSite] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSite(String(address || "").trim()), 700);
    return () => clearTimeout(timer);
  }, [address]);

  if (site.length < 8) return null;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site)}`;

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Window title="Satellite Map" href={mapsUrl}>
        <InteractiveSiteMap address={site} />
      </Window>
      <Window title="Street View" href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${encodeURIComponent(site)}`}>
        <InteractiveStreetView
          address={site}
          className="!h-full !w-full !rounded-none !border-0"
          fallback={
            <iframe
              title="Job Site Street View"
              className="h-full w-full border-0"
              src={`https://maps.google.com/maps?q=${encodeURIComponent(site)}&layer=c&z=17&output=embed`}
              loading="lazy"
              referrerPolicy="no-referrer"
              allowFullScreen
            />
          }
        />
        <span className="pointer-events-none absolute bottom-1.5 left-1.5 z-10 inline-flex items-center gap-1 rounded bg-white/85 px-1.5 py-0.5 text-[9px] font-medium text-slate-600">
          <MapPin className="h-2.5 w-2.5" /> Drag To Look Around
        </span>
      </Window>
    </div>
  );
}