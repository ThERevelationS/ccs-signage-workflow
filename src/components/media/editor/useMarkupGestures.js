import { useEffect, useRef } from "react";
import { usePointers } from "../usePointers";
import { beginGesture, continueGesture, endGesture } from "./markup/gestures";

export const HANDLE_GAP = 30;
const LINED = ["line", "arrow", "dimension"];
const DRAWN = ["pen", "highlight"];

// Every position the pointer passed through since the last event, so a quick
// stroke stays smooth.
function passed(event, point) {
  const steps = event.nativeEvent.getCoalescedEvents?.() || [];
  if (steps.length < 2) return [point];
  const [left, top] = [event.clientX - point[0], event.clientY - point[1]];
  return steps.map((step) => [step.clientX - left, step.clientY - top]);
}

// Joins pointer movements to the markup rules. Drawing redraws once per screen
// refresh, however fast the pointer reports.
export function useMarkupGestures({ viewport, doc, tool, style, selected, several, onSelect, onDraft, onFinish }) {
  const { view, move } = viewport;
  const run = useRef(null);
  const penUsed = useRef(false);
  const space = useRef(false);
  const redraw = useRef(0);

  useEffect(() => {
    const track = (event) => { if (event.key === " ") space.current = event.type === "keydown" && !event.target.closest?.("input, textarea"); };
    window.addEventListener("keydown", track);
    window.addEventListener("keyup", track);
    return () => {
      window.removeEventListener("keydown", track);
      window.removeEventListener("keyup", track);
      cancelAnimationFrame(redraw.current);
    };
  }, []);

  const toPhoto = ([x, y]) => [(x - view.x) / view.scale, (y - view.y) / view.scale];
  const show = () => {
    redraw.current ||= requestAnimationFrame(() => {
      redraw.current = 0;
      if (run.current?.draft) onDraft({ doc: run.current.draft, gesture: { ...run.current.gesture } });
    });
  };
  const clear = () => {
    cancelAnimationFrame(redraw.current);
    redraw.current = 0;
    run.current = null;
    onDraft(null);
  };

  return usePointers(viewport, {
    start: (point, event) => {
      if (!view || event.button > 1) return;
      const touch = event.pointerType === "touch";
      if (event.pointerType === "pen") penUsed.current = true;
      // Once someone draws with a stylus, their hand resting on the screen only moves the photo.
      const moving = event.button === 1 || space.current || (touch && penUsed.current);
      const reach = (touch ? 22 : 9) / view.scale;
      const begun = moving ? { gesture: { kind: "pan" } }
        : beginGesture({ doc, tool, style, selected, reach, gap: HANDLE_GAP / view.scale, touch, add: event.shiftKey || several }, toPhoto(point));
      if (begun.selected) onSelect(begun.selected);
      run.current = { gesture: begun.gesture, reach, from: point, moved: 0, slop: touch ? 7 : 3, draft: null };
    },
    drag: (point, last, event) => {
      const now = run.current;
      if (!now) return;
      now.moved = Math.max(now.moved, Math.hypot(point[0] - now.from[0], point[1] - now.from[1]));
      if (now.moved < now.slop) return;
      const { gesture } = now;
      if (gesture.kind === "pan") {
        move((known) => ({ ...known, x: known.x + point[0] - last[0], y: known.y + point[1] - last[1] }));
        return;
      }
      const type = gesture.object?.type;
      const snap = event.shiftKey !== Boolean(style.snap && LINED.includes(type));
      const steps = DRAWN.includes(type) && gesture.kind === "create" ? passed(event, point) : [point];
      for (const step of steps) now.draft = continueGesture(gesture, doc, toPhoto(step), snap);
      show();
    },
    end: () => {
      const now = run.current;
      if (!now) return;
      clear();
      if (now.gesture.kind !== "pan") onFinish(endGesture(now.gesture, doc, now.draft || doc, { still: !now.draft, reach: now.reach }));
    },
    cancel: clear,
  });
}