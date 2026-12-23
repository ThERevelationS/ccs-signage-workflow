import { useEffect, useState } from "react";
import { ImageOff, Loader2 } from "lucide-react";
import { usePhotoLink } from "../links";
import { cachedTile } from "../tiles";
import ZoomPhoto from "./ZoomPhoto";
import { loadImage } from "../imageTools";

function Problem({ text }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center" role="alert">
      <ImageOff className="h-9 w-9 text-neutral-500" aria-hidden="true" />
      <p className="max-w-sm text-sm text-neutral-300">{text}</p>
    </div>
  );
}

// One photo or video. The small picture the gallery already has stands in until
// the full one arrives, so there is never an empty screen.
export default function ViewerStage({ asset, part, neighbors, photoTasks, onPin, onStep }) {
  const { url, error } = usePhotoLink(asset, part, neighbors);
  const [picture, setPicture] = useState(null);
  const [broken, setBroken] = useState(false);
  const video = asset.kind === "video";
  const tile = cachedTile(asset);

  useEffect(() => {
    if (!url || video) return undefined;
    let live = true;
    loadImage(url).then(
      (image) => { if (live) setPicture({ url, w: image.naturalWidth, h: image.naturalHeight }); },
      () => { if (live) setBroken(true); },
    );
    return () => { live = false; };
  }, [url, video]);

  if (error) return <Problem text={error} />;
  if (broken) return <Problem text={video ? "This browser can't play this video. Download it to watch it." : "This browser can't open this photo's format. Download the original to view it."} />;
  if (video && url) return <video src={url} poster={tile || undefined} controls playsInline preload="metadata" onError={() => setBroken(true)} className="absolute inset-0 h-full w-full object-contain" />;
  if (picture) return <ZoomPhoto asset={asset} picture={picture} marked={part === "shown" && asset.annotated} photoTasks={photoTasks} onPin={onPin} onStep={onStep} />;
  return (
    <>
      {tile && <img src={tile} alt="" className="absolute inset-0 h-full w-full object-contain" />}
      <Loader2 className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 animate-spin" aria-label="Opening photo" />
    </>
  );
}