// Any screen can open a task's photos. One window, kept with the page frame,
// shows them, so boards don't each carry their own.
import { useSyncExternalStore } from "react";
import { errorCode, errorText } from "../mediaClient";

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

// onChange runs when the task itself changed, so the screen behind can reload.
export function openTask(task, { onChange, notice } = {}) {
  opened += 1;
  publish({ at: opened, task, onChange, notice });
}
export const closeTask = () => publish(null);
export const useTaskWindow = () => useSyncExternalStore(subscribe, () => current);

// A task refused for missing proof opens on what it still needs, instead of
// only saying no. Returns false for every other kind of problem.
export function showMissingProof(error, task, onChange) {
  if (errorCode(error) !== "evidence") return false;
  openTask(task, { onChange, notice: errorText(error) });
  return true;
}