import { useCallback, useMemo, useRef, useState } from "react";
import { nextSelection } from "./galleryModel";

export function useSelection(items) {
  const [selected, setSelected] = useState(() => new Set());
  const [choosing, setChoosing] = useState(false);
  const anchor = useRef("");
  const order = useRef([]);
  order.current = useMemo(() => items.map((item) => item.id), [items]);

  const toggle = useCallback((id, range = false) => {
    const from = anchor.current;
    anchor.current = id;
    setSelected((current) => nextSelection(current, order.current, id, { range, anchor: from }));
  }, []);

  const setMany = useCallback((ids, on) => setSelected((current) => {
    const next = new Set(current);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    return next;
  }), []);

  const clear = useCallback(() => {
    anchor.current = "";
    setSelected(new Set());
    setChoosing(false);
  }, []);

  const start = useCallback(() => setChoosing(true), []);
  return { selected, active: choosing || selected.size > 0, toggle, setMany, clear, start };
}