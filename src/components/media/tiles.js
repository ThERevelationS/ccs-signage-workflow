// Thumbnails. App-storage photos arrive with a link; photos kept in Google
// Drive are fetched in batches, so a screen of 40 tiles costs two requests.
import { mediaCall } from "./mediaClient";

const BATCH = 24;
const KEEP = 900;
const known = new Map();
const waiting = new Map();
let timer = null;

export const tileKey = (asset) => `${asset.id}:${asset.annotation_version || 0}`;
const isFresh = (link) => Boolean(link?.url) && (!link.expires_at || link.expires_at > Date.now() + 60_000);

function remember(key, link) {
  known.set(key, link);
  if (known.size <= KEEP) return;
  const [oldest, value] = known.entries().next().value;
  known.delete(oldest);
  if (value.url.startsWith("blob:")) URL.revokeObjectURL(value.url);
}

export function cachedTile(asset) {
  const seen = known.get(tileKey(asset));
  if (isFresh(seen)) return seen.url;
  return isFresh(asset.links?.thumb) ? asset.links.thumb.url : "";
}

// Uses the picture this device already has instead of asking for it back.
export const seedTile = (asset, blob) => remember(tileKey(asset), { url: URL.createObjectURL(blob) });

function toBlob({ data, mime }) {
  const text = atob(data);
  return new Blob([Uint8Array.from(text, (letter) => letter.charCodeAt(0))], { type: mime });
}

async function fetchBatch() {
  const batch = [...waiting.values()].slice(0, BATCH);
  batch.forEach((entry) => waiting.delete(entry.key));
  timer = waiting.size ? setTimeout(fetchBatch, 0) : null;
  const { tiles } = await mediaCall("tiles", { ids: batch.map((entry) => entry.id) }).catch(() => ({ tiles: {} }));
  for (const { id, key, resolve } of batch) {
    const tile = tiles[id];
    const url = tile?.data ? URL.createObjectURL(toBlob(tile)) : tile?.url || "";
    if (url) remember(key, { url, expires_at: tile.expires_at });
    resolve(url);
  }
}

export function loadTile(asset) {
  const key = tileKey(asset);
  if (waiting.has(key)) return waiting.get(key).promise;
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  waiting.set(key, { id: asset.id, key, promise, resolve });
  timer ||= setTimeout(fetchBatch, 30);
  return promise;
}