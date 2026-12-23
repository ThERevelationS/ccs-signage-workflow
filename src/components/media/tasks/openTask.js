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

export function openTask({ work_order_id, task_id, text, timestamp }, notice = "") {
  opened += 1;
  publish({ at: opened, notice, task: { work_order_id, task_id, text, timestamp } });
}
export const closeTask = () => publish(null);
export const useOpenTask = () => useSyncExternalStore(subscribe, () => current);

// A task refused for missing proof opens on what it still needs, instead of
// only saying no. Returns false for every other kind of problem.
export function showMissingProof(error, task) {
  if (errorCode(error) !== "evidence") return false;
  openTask(task, errorText(error));
  return true;
}