// Markup that hasn't been saved yet stays on the device, so a dropped
// connection, a closed tab or the Back button never costs someone their work.
import { useCallback, useEffect, useRef } from "react";

const LIST = "ccsMarkupDrafts";
const MOST = 5;
const slot = (id) => `ccsMarkupDraft.${id}`;

function listed() {
  try {
    return JSON.parse(localStorage.getItem(LIST) || "[]");
  } catch {
    return [];
  }
}

export function dropDraft(id) {
  localStorage.removeItem(slot(id));
  localStorage.setItem(LIST, JSON.stringify(listed().filter((known) => known !== id)));
}

export function keepDraft(id, version, doc) {
  const order = [id, ...listed().filter((known) => known !== id)];
  order.slice(MOST).forEach((old) => localStorage.removeItem(slot(old)));
  // A full device only costs this safety net, so editing carries on.
  try {
    localStorage.setItem(LIST, JSON.stringify(order.slice(0, MOST)));
    localStorage.setItem(slot(id), JSON.stringify({ version, doc }));
  } catch {
    localStorage.removeItem(slot(id));
  }
}

// Keeps the draft up to date while someone edits, including at the moment they
// leave. Returns a way to forget it once the markup is saved or thrown away.
export function useKeptDraft(id, version, doc, dirty) {
  const latest = useRef({ doc, dirty });
  latest.current = { doc, dirty };
  const over = useRef(false);
  const keep = useCallback(() => {
    if (over.current) return;
    if (latest.current.dirty) keepDraft(id, version, latest.current.doc);
    else dropDraft(id);
  }, [id, version]);
  useEffect(() => {
    const timer = setTimeout(keep, 600);
    return () => clearTimeout(timer);
  }, [doc, keep]);
  useEffect(() => keep, [keep]);
  return useCallback(() => {
    over.current = true;
    dropDraft(id);
  }, [id]);
}

// Only a draft started from the version that is still current is picked up.
export function readDraft(id, version) {
  try {
    const draft = JSON.parse(localStorage.getItem(slot(id)) || "null");
    return draft?.version === version && draft.doc?.format === 1 ? draft.doc : null;
  } catch {
    return null;
  }
}