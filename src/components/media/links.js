// Short-lived links to full-size files, requested several photos at a time and
// reused until shortly before they expire.
import { useEffect, useState } from "react";
import { errorText, mediaCall } from "./mediaClient";

const cache = new Map();
const keyOf = (asset, part) => `${asset.id}:${asset.annotation_version || 0}:${part}`;
const usable = (link) => link && link.expires_at > Date.now() + 120_000;

export async function photoLinks(assets, part = "shown") {
  const missing = assets.filter((asset) => !usable(cache.get(keyOf(asset, part))));
  for (let start = 0; start < missing.length; start += 100) {
    const batch = missing.slice(start, start + 100);
    const { links } = await mediaCall("links", { ids: batch.map((asset) => asset.id), part });
    for (const asset of batch) if (links[asset.id]) cache.set(keyOf(asset, part), links[asset.id]);
  }
  return Object.fromEntries(assets.map((asset) => [asset.id, cache.get(keyOf(asset, part))]));
}

export async function photoLink(asset, part) {
  const link = (await photoLinks([asset], part))[asset.id];
  if (!link) throw new Error("This file is not available right now.");
  return link.url;
}

// The current photo's link. Its neighbors are fetched in the same request and
// their pictures loaded ahead, so moving through a gallery feels instant.
export function usePhotoLink(asset, part, neighbors) {
  const [state, setState] = useState({ key: "", url: "", error: "" });
  const key = keyOf(asset, part);

  useEffect(() => {
    let live = true;
    photoLinks([asset, ...neighbors], part).then((links) => {
      if (!live) return;
      const url = links[asset.id]?.url || "";
      setState({ key, url, error: url ? "" : "This file is not available right now." });
      for (const next of neighbors) {
        if (next.kind !== "photo" || !links[next.id]) continue;
        const image = new Image();
        image.crossOrigin = "anonymous";
        image.src = links[next.id].url;
      }
    }, (error) => { if (live) setState({ key, url: "", error: errorText(error) }); });
    return () => { live = false; };
  }, [asset, part, key, neighbors]);

  return state.key === key ? state : { key, url: "", error: "" };
}