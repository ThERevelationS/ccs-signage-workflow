// Where a photo sits on screen: `scale` screen pixels per photo pixel, with the
// photo's corner at x, y. The viewer and the markup editor share these rules.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

const middle = ([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const spread = ([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;

export function fitView(screen, box, pad = 0) {
  const scale = Math.max(0.001, Math.min((screen.width - pad * 2) / box.w, (screen.height - pad * 2) / box.h));
  return { scale, x: (screen.width - box.w * scale) / 2 - box.x * scale, y: (screen.height - box.h * scale) / 2 - box.y * scale };
}

// Zooms around one point on the screen, which stays where it is.
export function zoomAt(view, [px, py], factor, { min, max }) {
  const scale = Math.min(max, Math.max(min, view.scale * factor));
  const change = scale / view.scale;
  return { scale, x: px - (px - view.x) * change, y: py - (py - view.y) * change };
}

// Follows two fingers: how far apart they are sets the zoom, and the point
// between them carries the photo along.
export function pinchView(view, before, after, limits) {
  const [bx, by] = middle(before);
  const [ax, ay] = middle(after);
  const zoomed = zoomAt(view, [bx, by], spread(after) / spread(before), limits);
  return { ...zoomed, x: zoomed.x + ax - bx, y: zoomed.y + ay - by };
}

// Centers the photo while it fits, and stops it being dragged out of sight when
// it doesn't. `slack` lets an edge be pulled in from the side of the screen.
export function holdView(view, screen, box, slack = 0) {
  const hold = (offset, start, length, room) => {
    if (length <= room) return (room - length) / 2 - start;
    return Math.min(slack, Math.max(room - length - slack, offset + start)) - start;
  };
  return {
    scale: view.scale,
    x: hold(view.x, box.x * view.scale, box.w * view.scale, screen.width),
    y: hold(view.y, box.y * view.scale, box.h * view.scale, screen.height),
  };
}

// `frame` goes on the element the photo sits in. A full-screen window puts its
// contents on the page a moment after this first runs, so the element is
// followed as it arrives rather than expected to be there already.
export function useViewport(box, { pad = 0, slack = 0, closest = 8 } = {}) {
  const [element, frame] = useState(null);
  const [screen, setScreen] = useState(null);
  const [view, setView] = useState(null);
  const placed = useRef({ box: "", zoomed: false });
  const { x, y, w, h } = box;
  const limits = useMemo(() => {
    const min = screen ? fitView(screen, { x, y, w, h }, pad).scale : 1;
    return { min, max: Math.max(min * closest, 2) };
  }, [screen, x, y, w, h, pad, closest]);

  useLayoutEffect(() => {
    if (!element) return undefined;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = element;
      if (width && height) setScreen((known) => (known?.width === width && known.height === height ? known : { width, height }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [element]);

  const fit = useCallback(() => {
    if (!screen) return;
    placed.current.zoomed = false;
    setView(fitView(screen, { x, y, w, h }, pad));
  }, [screen, x, y, w, h, pad]);

  // A new crop or photo is fitted to the screen. A resized window only refits
  // when the person hasn't zoomed in to look at something.
  useLayoutEffect(() => {
    if (!screen) return;
    const key = [x, y, w, h].join();
    if (placed.current.box !== key || !placed.current.zoomed) fit();
    else setView((current) => holdView(current, screen, { x, y, w, h }, slack));
    placed.current.box = key;
  }, [screen, x, y, w, h, slack, fit]);

  const move = useCallback((change) => {
    setView((current) => {
      if (!current) return current;
      const next = holdView(change(current, limits), screen, { x, y, w, h }, slack);
      placed.current.zoomed = next.scale > limits.min * 1.01;
      return next;
    });
  }, [limits, screen, x, y, w, h, slack]);

  const zoomBy = useCallback((factor, at) => {
    if (screen) move((current, range) => zoomAt(current, at || [screen.width / 2, screen.height / 2], factor, range));
  }, [move, screen]);

  useEffect(() => {
    if (!element) return undefined;
    const onWheel = (event) => {
      event.preventDefault();
      const { left, top } = element.getBoundingClientRect();
      const distance = event.deltaY * (event.deltaMode === 1 ? 33 : 1);
      // A trackpad pinch arrives as small wheel steps with ctrl held down.
      zoomBy(Math.exp(-distance * (event.ctrlKey ? 0.01 : 0.0016)), [event.clientX - left, event.clientY - top]);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [element, zoomBy]);

  return { frame, screen, view, limits, fit, move, zoomBy, zoomed: Boolean(view && view.scale > limits.min * 1.01) };
}