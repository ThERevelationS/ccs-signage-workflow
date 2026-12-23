// Boards and windows each hold their own copy of a job. This tells them when a
// task on it was changed from the photo screens.
import { useEffect, useRef } from "react";
import { staffEntities } from "@/components/staff/staffEntities";
import { fetchAllWorkOrders } from "@/lib/workOrderCache";
import { OFFICE } from "./taskModel";

const watchers = new Set();

// `saved` is the job as it was just stored, when the caller has it. Office
// tasks have no job, so their screens reload instead.
export async function jobChanged(id, saved = null) {
  let job = saved;
  if (id !== OFFICE) {
    fetchAllWorkOrders().catch(() => {});
    job ||= await staffEntities.WorkOrder.get(id).catch(() => null);
  }
  watchers.forEach((listener) => listener(id, job));
}

export function useJobChanges(handle) {
  const latest = useRef(handle);
  latest.current = handle;
  useEffect(() => {
    const listener = (id, job) => latest.current(id, job);
    watchers.add(listener);
    return () => watchers.delete(listener);
  }, []);
}