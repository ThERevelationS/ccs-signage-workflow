import { useRef, useState } from "react";
import { toast } from "@/components/ui/use-toast";
import { saveToDevice } from "./imageTools";
import { errorText, mediaCall } from "./mediaClient";
import { buildZip, uniqueNames } from "./zip";

const AT_ONCE = 3;
// Larger selections arrive as several zips, so a phone never has to hold them all.
const ZIP_BYTES = 350 * 1024 * 1024;

const nameOf = (file) => (file.part === "edited_preview" ? `${file.name.replace(/\.[^.]+$/, "")} marked up.jpg` : file.name);

async function readFile(file, signal) {
  const response = await fetch(file.url, { signal });
  if (!response.ok) throw new Error("This file could not be downloaded.");
  return response.blob();
}

// marked: hand out the marked-up copy of photos that have one.
export async function downloadPhotos(ids, { marked, label, onProgress, signal }) {
  let held = [];
  let zips = 0;
  let done = 0;
  let missed = 0;
  const saveZip = async (last) => {
    if (!held.length) return;
    zips += 1;
    const names = uniqueNames(held.map(({ file }) => nameOf(file)));
    const files = await Promise.all(held.map(async ({ file, blob }, index) => ({ name: names[index], bytes: new Uint8Array(await blob.arrayBuffer()), date: new Date(file.captured_at) })));
    saveToDevice(buildZip(files), last && zips === 1 ? `${label}.zip` : `${label} part ${zips}.zip`);
    held = [];
  };

  for (let start = 0; start < ids.length; start += 100) {
    const batch = ids.slice(start, start + 100);
    const { links } = await mediaCall("links", { ids: batch, part: marked ? "marked" : "original" });
    const waiting = batch.map((id) => links[id]).filter(Boolean);
    missed += batch.length - waiting.length;
    if (ids.length === 1 && waiting.length) {
      saveToDevice(await readFile(waiting[0], signal), nameOf(waiting[0]));
      return { missed };
    }
    while (waiting.length) {
      const group = waiting.splice(0, AT_ONCE);
      const blobs = await Promise.all(group.map((file) => readFile(file, signal).catch((error) => { if (signal.aborted) throw error; return null; })));
      group.forEach((file, index) => { if (blobs[index]) held.push({ file, blob: blobs[index] }); else missed += 1; });
      done += group.length;
      onProgress(done);
      if (held.reduce((sum, { blob }) => sum + blob.size, 0) > ZIP_BYTES) await saveZip(false);
    }
  }
  await saveZip(true);
  return { missed };
}

export function useDownload() {
  const [progress, setProgress] = useState(null);
  const stop = useRef(null);
  const start = async (ids, options) => {
    stop.current = new AbortController();
    const { signal } = stop.current;
    setProgress({ done: 0, total: ids.length });
    try {
      const { missed } = await downloadPhotos(ids, { label: "Photos", ...options, signal, onProgress: (done) => setProgress({ done, total: ids.length }) });
      if (missed) toast({ variant: "destructive", title: `${missed} of ${ids.length} couldn't be downloaded`, description: "Those files aren't available right now." });
    } catch (error) {
      if (!signal.aborted) toast({ variant: "destructive", title: "The download stopped", description: errorText(error) });
    } finally {
      setProgress(null);
    }
  };
  return { progress, start, cancel: () => stop.current?.abort() };
}