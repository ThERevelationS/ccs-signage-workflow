// The gallery scrolls with whatever page it sits in: the app's main area, a
// split-view pane or a dialog. These find that area and remember the place.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

function scrollParent(element) {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(window.getComputedStyle(node).overflowY)) return node;
  }
  return document.scrollingElement;
}

const offsetIn = (scroller, element) => element.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;

export function useScrollArea(list) {
  const [area, setArea] = useState({ scroller: null, width: 0, top: 0 });
  useLayoutEffect(() => {
    const element = list.current;
    const scroller = scrollParent(element);
    const measure = () => {
      const width = element.clientWidth;
      const top = Math.round(offsetIn(scroller, element));
      setArea((known) => (known.width === width && Math.abs(known.top - top) < 2 ? known : { scroller, width, top }));
    };
    measure();
    // Watching the parent as well catches a toolbar that grew a second row.
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(element.parentElement);
    return () => observer.disconnect();
  }, [list]);
  return area;
}

const places = new Map();

// Coming back to a gallery returns to the same spot. A new filter starts from
// the top of the gallery instead.
export function useScrollMemory(scroller, list, key, ready) {
  const current = useRef("");
  useLayoutEffect(() => {
    if (!scroller || !ready || current.current === key) return;
    const firstVisit = !current.current;
    current.current = key;
    const start = offsetIn(scroller, list.current.parentElement) - (parseFloat(window.getComputedStyle(scroller).paddingTop) || 0);
    if (places.has(key)) scroller.scrollTop = places.get(key);
    else if (!firstVisit && scroller.scrollTop > start) scroller.scrollTop = start;
  }, [scroller, list, key, ready]);

  useEffect(() => {
    if (!scroller || !ready) return undefined;
    const remember = () => places.set(key, scroller.scrollTop);
    scroller.addEventListener("scroll", remember, { passive: true });
    return () => scroller.removeEventListener("scroll", remember);
  }, [scroller, key, ready]);
}