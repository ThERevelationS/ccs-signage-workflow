import { useCallback, useState } from "react";

const DEEP = 100;

// Undo and redo. Changes that share a `key`, such as typing one word or sliding
// one slider, count as a single step.
export function useHistory(saved, unsaved) {
  const [state, setState] = useState(() => (unsaved ? { past: [saved], doc: unsaved, future: [], key: "" } : { past: [], doc: saved, future: [], key: "" }));

  const commit = useCallback((change, key = "") => setState((current) => {
    const doc = typeof change === "function" ? change(current.doc) : change;
    if (doc === current.doc) return current;
    const together = key && key === current.key;
    return { past: together ? current.past : [...current.past.slice(1 - DEEP), current.doc], doc, future: [], key };
  }), []);

  const undo = useCallback(() => setState((current) => {
    if (!current.past.length) return current;
    return { past: current.past.slice(0, -1), doc: current.past.at(-1), future: [current.doc, ...current.future], key: "" };
  }), []);

  const redo = useCallback(() => setState((current) => {
    if (!current.future.length) return current;
    return { past: [...current.past, current.doc], doc: current.future[0], future: current.future.slice(1), key: "" };
  }), []);

  return { doc: state.doc, commit, undo, redo, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}