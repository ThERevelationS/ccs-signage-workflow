import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, MapPinOff } from "lucide-react";
import { useAuth } from "@/components/auth/EmailGate";
import { loadGoogleMaps } from "@/components/fleet/loadGoogleMaps";
import MediaThumb from "../MediaThumb";
import { errorText, mediaCall } from "../mediaClient";
import { clockTime, dayTitle } from "./galleryModel";
import { clusterPhotos } from "./mapClusters";

const MOST = 480;
const NONE = [];

async function loadLocated(filters) {
  let page = { next_cursor: "", has_more: true };
  let total = 0;
  const items = [];
  while (page.has_more && items.length < MOST) {
    page = await mediaCall("list", { filters, limit: 80, cursor: page.next_cursor });
    total = page.total ?? total;
    items.push(...page.items);
  }
  return { items, total };
}

export default function PhotoMap({ jobId, filters, onOpen }) {
  const { sessionToken } = useAuth();
  const holder = useRef(null);
  const [map, setMap] = useState(null);
  const [zoom, setZoom] = useState(4);
  const [problem, setProblem] = useState("");
  const [picked, setPicked] = useState(NONE);
  const { data, isLoading, error } = useQuery({
    queryKey: ["media", "map", jobId || "all", filters],
    queryFn: () => loadLocated({ ...filters, located: true, ...(jobId ? { work_order_id: jobId } : {}) }),
  });
  const photos = data?.items || NONE;

  useEffect(() => {
    let live = true;
    loadGoogleMaps(sessionToken).then((maps) => {
      if (!live) return;
      const made = new maps.Map(holder.current, {
        center: { lat: 39.1, lng: -84.5 }, zoom: 4, mapTypeId: "roadmap", clickableIcons: false, streetViewControl: false, fullscreenControl: false, gestureHandling: "greedy",
      });
      made.addListener("zoom_changed", () => setZoom(made.getZoom()));
      setMap(made);
    }).catch(() => { if (live) setProblem("The map couldn't be loaded. Check your connection and try again."); });
    return () => { live = false; };
  }, [sessionToken]);

  useEffect(() => {
    setPicked(NONE);
    if (!map || !photos.length) return;
    const { maps } = window.google;
    const area = new maps.LatLngBounds();
    photos.forEach((photo) => area.extend({ lat: photo.gps_lat, lng: photo.gps_lng }));
    map.fitBounds(area, 64);
    // Photos from a single spot would otherwise zoom in as far as the map goes.
    maps.event.addListenerOnce(map, "idle", () => { if (map.getZoom() > 18) map.setZoom(18); });
  }, [map, photos]);

  useEffect(() => {
    if (!map) return undefined;
    const { maps } = window.google;
    const markers = clusterPhotos(photos, zoom).map(({ photos: members, lat, lng }) => {
      const several = members.length > 1;
      const marker = new maps.Marker({
        map,
        position: { lat, lng },
        title: several ? `${members.length} photos` : `${members[0].client_name}, ${dayTitle(members[0].captured_day)}`,
        label: several ? { text: String(members.length), color: "#ffffff", fontSize: "12px", fontWeight: "700" } : undefined,
        icon: { path: maps.SymbolPath.CIRCLE, scale: several ? 13 + Math.min(9, members.length / 4) : 8, fillColor: "#7c3aed", fillOpacity: 1, strokeColor: "#ffffff", strokeWeight: 2.5 },
      });
      marker.addListener("click", () => setPicked(members));
      return marker;
    });
    return () => markers.forEach((marker) => marker.setMap(null));
  }, [map, photos, zoom]);

  const message = problem || (error && errorText(error)) || (data && !photos.length && "None of these photos have a location. Photos taken with the camera here record one when location is allowed.");
  return (
    <div className="relative h-[70vh] min-h-96 overflow-hidden rounded-lg border bg-slate-200 dark:bg-slate-800">
      <div ref={holder} className="absolute inset-0" />
      {(isLoading || (!map && !problem)) && <Loader2 className="absolute left-1/2 top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-1/2 animate-spin text-violet-600" aria-label="Loading map" />}
      {message && (
        <p role="status" className="absolute left-1/2 top-4 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-lg bg-background px-4 py-2.5 text-sm shadow-lg">
          <MapPinOff className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />{message}
        </p>
      )}
      {data?.total > photos.length && <p className="absolute left-3 top-3 rounded-md bg-background px-2.5 py-1.5 text-xs shadow">Showing the newest {photos.length} of {data.total.toLocaleString()}</p>}
      {picked.length > 0 && (
        <div className="absolute inset-x-2 bottom-2 flex gap-2 overflow-x-auto rounded-lg bg-background p-2 shadow-lg" role="group" aria-label="Photos at this spot">
          {picked.map((photo) => (
            <button key={photo.id} type="button" onClick={() => onOpen(photo.id)} className="w-36 shrink-0 text-left outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
              <span className="block h-24 overflow-hidden rounded-md"><MediaThumb asset={photo} /></span>
              <span className="mt-1 block truncate text-xs font-medium">{photo.client_name}</span>
              <span className="block truncate text-xs text-muted-foreground">{dayTitle(photo.captured_day)} {clockTime(photo)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}