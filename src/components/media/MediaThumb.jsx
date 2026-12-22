import { useEffect, useState } from "react";
import { Film, ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { cachedTile, loadTile } from "./tiles";

export default function MediaThumb({ asset, className }) {
  const [url, setUrl] = useState(() => cachedTile(asset));
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let live = true;
    const ready = cachedTile(asset);
    setUrl(ready);
    setMissing(!ready && !asset.has_tile);
    if (!ready && asset.has_tile) {
      loadTile(asset).then((next) => {
        if (!live) return;
        setUrl(next);
        setMissing(!next);
      });
    }
    return () => { live = false; };
  }, [asset]);

  if (url) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => { setUrl(""); setMissing(true); }}
        className={cn("h-full w-full select-none object-cover", className)}
      />
    );
  }
  const Icon = asset.kind === "video" ? Film : ImageOff;
  return (
    <span className={cn("grid h-full w-full place-items-center bg-slate-200 dark:bg-slate-800", !missing && "animate-pulse", className)}>
      {missing && <Icon className="h-6 w-6 text-slate-400" aria-hidden="true" />}
    </span>
  );
}