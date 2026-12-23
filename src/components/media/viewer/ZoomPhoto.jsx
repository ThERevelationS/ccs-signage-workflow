import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { loadImage } from "../imageTools";
import { photoLink } from "../links";
import { ToolButton } from "../ui";
import { usePointers } from "../usePointers";
import { useViewport } from "../viewport";
import PinHint from "./PinHint";
import PinLayer from "./PinLayer";
import { toOriginal } from "./pinFrame";

const SWIPE = 60;

// Zoomed past what the preview can show, the original is fetched and takes its
// place. A marked-up copy has no sharper version, so it stays as it is.
function useSharper(asset, picture, view, marked) {
  const [sharp, setSharp] = useState("");
  const wanted = !marked && Boolean(view) && view.scale * (window.devicePixelRatio || 1) > 1.2 && (asset.width || 0) > picture.w * 1.2;
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    photoLink(asset, "original").then((url) => loadImage(url).then(() => { if (live) setSharp(url); })).catch(() => {});
    return () => { live = false; };
  }, [wanted, asset]);
  return sharp || picture.url;
}

export default function ZoomPhoto({ asset, picture, marked, photoTasks, onPin, onStep }) {
  const box = useMemo(() => ({ x: 0, y: 0, w: picture.w, h: picture.h }), [picture]);
  const viewport = useViewport(box);
  const { frame, view, fit, move, zoomBy, zoomed, limits } = viewport;
  const [slide, setSlide] = useState(0);
  const press = useRef(null);
  const lastTap = useRef({ at: 0, point: [0, 0] });
  const source = useSharper(asset, picture, view, marked);

  const { placing } = photoTasks;
  const pinAt = (point) => {
    const spot = { x: (point[0] - view.x) / (picture.w * view.scale), y: (point[1] - view.y) / (picture.h * view.scale) };
    const onPhoto = spot.x >= 0 && spot.x <= 1 && spot.y >= 0 && spot.y <= 1;
    if (onPhoto && photoTasks.ready) onPin(toOriginal(spot, photoTasks.frame));
  };

  const zoomTo = (point) => (zoomed ? fit() : zoomBy(3, point));
  const pointers = usePointers(viewport, {
    start: (point) => { press.current = { point, moved: 0 }; },
    drag: (point, last, event) => {
      const [dx, dy] = [point[0] - press.current.point[0], point[1] - press.current.point[1]];
      press.current.moved = Math.max(press.current.moved, Math.hypot(dx, dy));
      if (zoomed) move((current) => ({ ...current, x: current.x + point[0] - last[0], y: current.y + point[1] - last[1] }));
      else if (!placing && event.pointerType !== "mouse" && Math.abs(dx) > Math.abs(dy)) setSlide(dx);
    },
    end: (point) => {
      if (!zoomed && Math.abs(slide) > SWIPE) onStep(slide < 0 ? 1 : -1);
      setSlide(0);
      if (press.current.moved > 8) return;
      if (placing) {
        pinAt(point);
        return;
      }
      const { at, point: tapped } = lastTap.current;
      const again = Date.now() - at < 320 && Math.hypot(point[0] - tapped[0], point[1] - tapped[1]) < 30;
      lastTap.current = { at: again ? 0 : Date.now(), point };
      if (again) zoomTo(point);
    },
    cancel: () => setSlide(0),
  });

  return (
    <>
      <div ref={frame} {...pointers} className={cn("absolute inset-0 touch-none overflow-hidden", placing ? "cursor-crosshair" : zoomed && "cursor-grab active:cursor-grabbing")}>
        {view && (
          <div className={cn("absolute inset-0", !slide && "transition-transform duration-200")} style={{ transform: `translateX(${slide}px)` }}>
            <img
              src={source}
              crossOrigin="anonymous"
              alt={asset.description || `${asset.client_name}, ${asset.file_name}`}
              draggable={false}
              className="absolute left-0 top-0 max-w-none origin-top-left"
              style={{ width: picture.w, height: picture.h, transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
            />
          </div>
        )}
      </div>
      {view && photoTasks.visible && <PinLayer tasks={photoTasks.tasks} frame={photoTasks.frame} view={view} picture={picture} slide={slide} inert={Boolean(placing)} />}
      {placing && <PinHint ready={photoTasks.ready} onCancel={photoTasks.stopPlacing} />}
      <div className="absolute bottom-3 right-3 flex items-center rounded-lg bg-black/60 max-md:hidden">
        <ToolButton icon={Minus} label="Zoom out" disabled={!zoomed} onClick={() => zoomBy(1 / 1.5)} />
        <span className="w-12 text-center text-xs text-neutral-300 tabular-nums">{view ? Math.round((view.scale / limits.min) * 100) : 100}%</span>
        <ToolButton icon={Plus} label="Zoom in" onClick={() => zoomBy(1.5)} />
        <ToolButton icon={Maximize} label="Fit to screen" disabled={!zoomed} onClick={fit} />
      </div>
    </>
  );
}