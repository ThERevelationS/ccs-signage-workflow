import { useEffect, useMemo, useState } from "react";
import { sizeOf } from "../imageTools";
import { adjustPhoto } from "./markup/draw";

// Above this many pixels a phone can run out of memory holding the original.
const COMFORTABLE = 24_000_000;

// The picture under the markup: the quick small copy at first, and the original
// once someone zooms in far enough to need it.
export function useEditorPicture(source, doc, view) {
  const [full, setFull] = useState(null);
  const detail = Math.max(...sizeOf(source.photo)) / Math.max(doc.width, doc.height);
  const wanted = Boolean(view) && !full && doc.width * doc.height <= COMFORTABLE && view.scale * (window.devicePixelRatio || 1) > detail * 1.3;
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    source.loadFull().then((image) => { if (live && image) setFull(image); });
    return () => { live = false; };
  }, [wanted, source]);

  const { adjust } = doc;
  const adjusted = Object.values(adjust).some(Boolean);
  return useMemo(() => (adjusted ? adjustPhoto(source.photo, adjust) : full || source.photo), [adjusted, adjust, full, source.photo]);
}