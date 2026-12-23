import { useEffect, useState } from "react";
import { ArrowLeftRight, Columns2, Layers, Loader2, SplitSquareHorizontal, X } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { clockTime, dayTitle } from "../gallery/galleryModel";
import { photoLinks } from "../links";
import { errorText } from "../mediaClient";
import { FullScreen, ToolButton } from "../ui";

const MODES = [["fade", "Fade", Layers], ["wipe", "Slide", SplitSquareHorizontal], ["side", "Side by side", Columns2]];
const when = (photo) => [dayTitle(photo.captured_day), clockTime(photo)].filter(Boolean).join(", ");
const PICTURE = "absolute inset-0 h-full w-full object-contain";

function Caption({ name, photo, className }) {
  return <p className={`min-w-0 text-xs text-neutral-300 ${className || ""}`}><span className="block font-semibold text-neutral-50">{name}</span><span className="block truncate">{when(photo)}</span></p>;
}

// Two photos on top of each other. Nothing is saved: both files stay as they are.
export default function CompareView({ photos, onClose }) {
  const [pair, setPair] = useState(() => [...photos].sort((a, b) => String(a.captured_at).localeCompare(String(b.captured_at))));
  const [mode, setMode] = useState("fade");
  const [share, setShare] = useState(50);
  const [state, setState] = useState({ links: null, error: "" });
  const [first, second] = pair;

  useEffect(() => {
    let live = true;
    photoLinks(photos).then(
      (links) => { if (live) setState({ links, error: photos.every((photo) => links[photo.id]) ? "" : "One of these photos is not available right now." }); },
      (error) => { if (live) setState({ links: null, error: errorText(error) }); },
    );
    return () => { live = false; };
  }, [photos]);

  const url = (photo) => state.links?.[photo.id]?.url;
  return (
    <FullScreen title="Compare two photos" onClose={onClose} onKey={(event) => { if (event.key === "ArrowLeft") setShare((now) => Math.max(0, now - 5)); if (event.key === "ArrowRight") setShare((now) => Math.min(100, now + 5)); }}>
      <div className="flex items-center gap-1 px-2 pb-1 pt-[max(6px,env(safe-area-inset-top))]">
        <ToolButton icon={X} label="Close" onClick={onClose} />
        <span className="flex-1" />
        {MODES.map(([value, label, icon]) => <ToolButton key={value} icon={icon} label={label} active={mode === value} onClick={() => setMode(value)}><span className="max-sm:hidden">{label}</span></ToolButton>)}
        <ToolButton icon={ArrowLeftRight} label="Swap the photos" onClick={() => setPair([second, first])} />
      </div>
      {state.error && <p role="alert" className="m-auto p-6 text-sm">{state.error}</p>}
      {!state.error && !state.links && <Loader2 className="m-auto h-8 w-8 animate-spin" aria-label="Opening photos" />}
      {!state.error && state.links && (mode === "side" ? (
        <div className="grid min-h-0 flex-1 gap-1 sm:grid-cols-2">{pair.map((photo) => <div key={photo.id} className="relative min-h-0"><img src={url(photo)} alt={`From ${when(photo)}`} className={PICTURE} /></div>)}</div>
      ) : (
        <div className="relative min-h-0 flex-1">
          <img src={url(first)} alt={`From ${when(first)}`} className={PICTURE} />
          <img src={url(second)} alt={`From ${when(second)}`} className={PICTURE} style={mode === "fade" ? { opacity: share / 100 } : { clipPath: `inset(0 0 0 ${100 - share}%)` }} />
          {mode === "wipe" && <span className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${100 - share}%` }} aria-hidden="true" />}
        </div>
      ))}
      <div className="flex items-center gap-4 px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3">
        <Caption name="First" photo={first} className="flex-1" />
        {mode !== "side" && <Slider value={[share]} onValueChange={([next]) => setShare(next)} max={100} step={1} aria-label="How much of the second photo shows" className="w-[44%] max-w-xl py-3" />}
        <Caption name="Second" photo={second} className="flex-1 text-right" />
      </div>
    </FullScreen>
  );
}