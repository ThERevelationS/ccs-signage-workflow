import { useCallback, useState } from "react";

const STORE = "ccsPhotoDisplay";
const DEFAULTS = { size: "medium", people: true, time: true, tags: false, oldestFirst: false };

function saved() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) || "{}") };
  } catch {
    return DEFAULTS;
  }
}

export function useDisplay() {
  const [display, setDisplay] = useState(saved);
  const change = useCallback((patch) => setDisplay((current) => {
    const next = { ...current, ...patch };
    localStorage.setItem(STORE, JSON.stringify(next));
    return next;
  }), []);
  return [display, change];
}