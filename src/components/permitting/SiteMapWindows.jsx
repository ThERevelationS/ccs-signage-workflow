import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";
import { ExternalLink, Loader2, MapPin } from "lucide-react";

/**
 * Square, fully interactive site windows: a live satellite map and a live
 * Street View panorama. Both are real Google embeds (drag, zoom, arrows, map
 * type) — the Street View panel opens the actual panorama at the address,
 * resolved server-side so the browser never needs a Maps JS key.
 */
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

// Resolves the panorama location for an address through the existing
// server-proxied street-view function (the map key stays server-side).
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

const Message = ({ children }) => (
  <div className="flex h-full w-full items-center justify-center p-4 text-center text-[11px] text-slate-500">
    {children}
  </div>
);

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
  const panoSrc = streetView.status === "ok"
    ? `https://maps.google.com/maps?q=&layer=c&cbll=${streetView.lat},${streetView.lng}${streetView.pano ? `&panoid=${encodeURIComponent(streetView.pano)}` : ""}&cbp=11,0,0,0,0&output=svembed`
    : "";

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Window title="Satellite Map" href={mapsUrl}>
        <iframe
          title="Job Site Satellite Map"
          className="h-full w-full border-0"
          src={`https://maps.google.com/maps?q=${encodeURIComponent(site)}&t=k&z=18&output=embed`}
          loading="lazy"
          referrerPolicy="no-referrer"
          allowFullScreen
        />
      </Window>
      <Window title="Street View" href={panoUrl}>
        {streetView.status === "ok" && (
          <iframe
            title="Job Site Street View"
            className="h-full w-full border-0"
            src={panoSrc}
            loading="lazy"
            referrerPolicy="no-referrer"
            allowFullScreen
          />
        )}
        {streetView.status === "loading" && (
          <Message><span className="inline-flex items-center gap-1.5"><Loader2 className="h-3 w-3 animate-spin" /> Opening Street View…</span></Message>
        )}
        {streetView.status === "none" && <Message><MapPin className="mr-1 h-3 w-3" /> No Street View coverage at this address</Message>}
        {streetView.status === "error" && <Message>Street View unavailable — try again</Message>}
        {streetView.status === "ok" && (
          <span className="pointer-events-none absolute bottom-1.5 left-1.5 z-10 inline-flex items-center gap-1 rounded bg-white/85 px-1.5 py-0.5 text-[9px] font-medium text-slate-600">
            <MapPin className="h-2.5 w-2.5" /> Drag To Look Around
          </span>
        )}
      </Window>
    </div>
  );
}