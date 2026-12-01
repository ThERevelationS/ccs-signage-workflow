import { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { getSessionToken, useAuth } from "@/components/auth/EmailGate";
import { loadGoogleMaps } from "./googleMapsLoader";
import { subscribeGoogleMapsAuthFailure } from "./googleMapsAuthFailure";
import { ExternalLink, Loader2, MapPin } from "lucide-react";

/**
 * Square, fully interactive site windows: a live satellite map and a live
 * Street View panorama. Both run on the Google Maps JS API with the address's
 * coordinates resolved server-side, so the wheel zooms without holding ctrl
 * and the windows carry only Google's compact controls. Any failure falls back
 * to the keyless embed.
 */
const Window = ({ title, href, children }) => (
  <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
    <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
      <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-600">{title}</span>
      {href && (
        <a href={href} target="_blank" rel="noreferrer"
          className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-slate-500 hover:text-slate-800">
          Open <ExternalLink className="h-3 w-3" />
        </a>
      )}
    </div>
    <div className="relative aspect-square w-full overflow-hidden bg-slate-100">{children}</div>
  </div>
);

const Message = ({ children }) => (
  <div className="flex h-full w-full items-center justify-center p-4 text-center text-xs text-slate-500">
    {children}
  </div>
);

// Panorama location for the address, resolved by the existing server-proxied
// function (the maps key never reaches the browser, and no client geocoding
// is needed).
function useStreetViewSite(address) {
  const [state, setState] = useState({ status: "idle" });
  useEffect(() => {
    if (address.length < 8) { setState({ status: "idle" }); return; }
    let cancelled = false;
    setState({ status: "loading" });
    const timer = setTimeout(async () => {
      try {
        const res = await base44.functions.invoke("streetViewPreview", {
          address,
          session_token: getSessionToken(),
        });
        if (cancelled) return;
        const data = res?.data || {};
        const lat = Number(data.lat);
        const lng = Number(data.lng);
        if (data.available && Number.isFinite(lat) && Number.isFinite(lng)) {
          setState({ status: "ok", lat, lng, pano: String(data.pano_id || "") });
        } else {
          setState({ status: "none" });
        }
      } catch {
        if (!cancelled) setState({ status: "error" });
      }
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [address]);
  return state;
}

function MapView({ lat, lng, address }) {
  const { sessionToken } = useAuth();
  const hostRef = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let observer = null;
    setFailed(false);
    const unsubscribe = subscribeGoogleMapsAuthFailure(() => { if (!cancelled) setFailed(true); });

    (async () => {
      try {
        const maps = await loadGoogleMaps(sessionToken);
        if (cancelled || !hostRef.current) return;
        const map = new maps.Map(hostRef.current, {
          center: { lat, lng },
          zoom: 18,
          mapTypeId: "hybrid",
          gestureHandling: "greedy",
          mapTypeControl: true,
          mapTypeControlOptions: {
            position: maps.ControlPosition.TOP_LEFT,
            style: maps.MapTypeControlStyle.HORIZONTAL_BAR,
          },
          streetViewControl: false,
          fullscreenControl: true,
          zoomControl: true,
          clickableIcons: true,
        });
        new maps.Marker({ position: { lat, lng }, map, title: address });
        if (typeof ResizeObserver !== "undefined" && hostRef.current) {
          observer = new ResizeObserver(() => maps.event.trigger(map, "resize"));
          observer.observe(hostRef.current);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      if (typeof unsubscribe === "function") unsubscribe();
      observer?.disconnect();
      if (hostRef.current) hostRef.current.innerHTML = "";
    };
  }, [lat, lng, address, sessionToken]);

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
  return <div ref={hostRef} className="h-full w-full" aria-label="Interactive satellite map" />;
}

function PanoView({ lat, lng, pano }) {
  const { sessionToken } = useAuth();
  const hostRef = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let statusTimer = null;
    setFailed(false);
    const unsubscribe = subscribeGoogleMapsAuthFailure(() => { if (!cancelled) setFailed(true); });

    (async () => {
      try {
        const maps = await loadGoogleMaps(sessionToken);
        if (cancelled || !hostRef.current) return;
        const panorama = new maps.StreetViewPanorama(hostRef.current, {
          ...(pano ? { pano } : { position: { lat, lng } }),
          pov: { heading: 0, pitch: 0 },
          zoom: 0,
          addressControl: true,
          addressControlOptions: { position: maps.ControlPosition.BOTTOM_LEFT },
          fullscreenControl: true,
          panControl: true,
          zoomControl: true,
          motionTracking: false,
          motionTrackingControl: false,
        });
        // A rejected pano renders Google's own error card — detect it and hand
        // the panel to the keyless embed instead of showing that card.
        statusTimer = setTimeout(() => {
          try {
            if (!cancelled && panorama.getStatus && panorama.getStatus() !== "OK") setFailed(true);
          } catch { if (!cancelled) setFailed(true); }
        }, 2500);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      if (statusTimer) clearTimeout(statusTimer);
      if (typeof unsubscribe === "function") unsubscribe();
      if (hostRef.current) hostRef.current.innerHTML = "";
    };
  }, [lat, lng, pano, sessionToken]);

  if (failed) {
    const src = `https://maps.google.com/maps?q=&layer=c&cbll=${lat},${lng}${pano ? `&panoid=${encodeURIComponent(pano)}` : ""}&cbp=11,0,0,0,0&output=svembed`;
    return (
      <iframe
        title="Job Site Street View"
        className="h-full w-full border-0"
        src={src}
        loading="lazy"
        referrerPolicy="no-referrer"
        allowFullScreen
      />
    );
  }
  return <div ref={hostRef} className="h-full w-full" aria-label="Interactive street view panorama" />;
}

export default function SiteMapWindows({ address }) {
  const [site, setSite] = useState("");
  const streetView = useStreetViewSite(site);

  useEffect(() => {
    const timer = setTimeout(() => setSite(String(address || "").trim()), 700);
    return () => clearTimeout(timer);
  }, [address]);

  if (site.length < 8) return null;

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site)}`;
  const panoUrl = streetView.status === "ok"
    ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${streetView.lat},${streetView.lng}`
    : `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${encodeURIComponent(site)}`;

  return (
    <div className="mx-auto grid w-full max-w-[1100px] gap-4 sm:grid-cols-2">
      <Window title="Satellite Map" href={mapsUrl}>
        {streetView.status === "ok"
          ? <MapView lat={streetView.lat} lng={streetView.lng} address={site} />
          : (
            <iframe
              title="Job Site Satellite Map"
              className="h-full w-full border-0"
              src={`https://maps.google.com/maps?q=${encodeURIComponent(site)}&t=k&z=18&output=embed`}
              loading="lazy"
              referrerPolicy="no-referrer"
              allowFullScreen
            />
          )}
      </Window>
      <Window title="Street View" href={panoUrl}>
        {streetView.status === "ok" && <PanoView lat={streetView.lat} lng={streetView.lng} pano={streetView.pano} />}
        {streetView.status === "loading" && (
          <Message><span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Opening Street View…</span></Message>
        )}
        {streetView.status === "none" && <Message><MapPin className="mr-1 h-3.5 w-3.5" /> No Street View coverage at this address</Message>}
        {streetView.status === "error" && <Message>Street View unavailable — try again</Message>}
        {streetView.status === "ok" && (
          <span className="pointer-events-none absolute bottom-2 right-2 z-10 inline-flex items-center gap-1 rounded bg-white/85 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
            <MapPin className="h-2.5 w-2.5" /> Drag To Look Around
          </span>
        )}
      </Window>
    </div>
  );
}