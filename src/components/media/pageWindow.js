// A window that any screen can open. It is drawn once, with the page frame, so
// boards don't each carry their own.
import { useSyncExternalStore } from "react";

export function makePageWindow() {
  let current = null;
  let opened = 0;
  const viewers = new Set();
  const publish = (next) => {
    current = next;
    viewers.forEach((notify) => notify());
  };
  const subscribe = (notify) => {
    viewers.add(notify);
    return () => viewers.delete(notify);
  };
  return {
    open: (what) => {
      opened += 1;
      publish({ ...what, at: opened });
    },
    close: () => publish(null),
    use: () => useSyncExternalStore(subscribe, () => current),
  };
}