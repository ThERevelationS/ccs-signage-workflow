import { useCallback, useState } from "react";

// A viewer panel left open or closed stays that way for the next photo and the
// next visit. Phones always start with the photo alone.
export function useViewerChoice(name, fallback) {
  const key = `ccsPhotoViewer.${name}`;
  const phone = window.innerWidth < 768;
  const [value, setValue] = useState(() => {
    if (phone) return false;
    const saved = localStorage.getItem(key);
    return saved === null ? fallback : saved === "1";
  });
  const change = useCallback((next) => {
    setValue(next);
    if (!phone) localStorage.setItem(key, next ? "1" : "0");
  }, [key, phone]);
  return [value, change];
}