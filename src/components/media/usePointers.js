import { useRef } from "react";
import { pinchView } from "./viewport";

// Follows a mouse, pen or fingers on the photo. One pointer goes to the
// handlers; a second finger always means zoom and pan, and calls off whatever
// the first one had started.
export function usePointers({ move }, handlers) {
  const down = useRef(new Map());
  const lead = useRef(null);
  const latest = useRef(handlers);
  latest.current = handlers;

  const place = (event) => {
    const { left, top } = event.currentTarget.getBoundingClientRect();
    return [event.clientX - left, event.clientY - top];
  };
  const lift = (event) => {
    if (!down.current.delete(event.pointerId) || lead.current !== event.pointerId) return;
    lead.current = null;
    if (event.type === "pointerup") latest.current.end?.(place(event), event);
    else latest.current.cancel?.();
  };

  return {
    onPointerDown: (event) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      down.current.set(event.pointerId, place(event));
      if (down.current.size === 1) {
        lead.current = event.pointerId;
        latest.current.start?.(place(event), event);
      } else if (lead.current !== null) {
        lead.current = null;
        latest.current.cancel?.();
      }
    },
    onPointerMove: (event) => {
      const last = down.current.get(event.pointerId);
      if (!last) return;
      const point = place(event);
      const before = [...down.current.values()];
      down.current.set(event.pointerId, point);
      if (before.length === 2) {
        const after = [...down.current.values()];
        move((view, limits) => pinchView(view, before, after, limits));
      } else if (lead.current === event.pointerId) latest.current.drag?.(point, last, event);
    },
    onPointerUp: lift,
    onPointerCancel: lift,
  };
}