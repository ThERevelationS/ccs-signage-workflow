import { useSyncExternalStore } from "react";
import { subscribeUploads, uploadSnapshot } from "./uploadManager";

export const useUploads = () => useSyncExternalStore(subscribeUploads, uploadSnapshot, uploadSnapshot);

export const isFinished = (item) => item.status === "done" || item.status === "duplicate";

export function uploadStatus(item) {
  if (item.status === "uploading") return item.progress === null ? "Uploading" : `Uploading ${item.progress}%`;
  return {
    queued: "Waiting its turn",
    preparing: "Getting ready",
    processing: "Checking the copy",
    waiting: "Trying again soon",
    offline: "Waiting for a connection",
    storage: "Waiting for storage",
    done: "Added",
    duplicate: "Already in this job",
    failed: "Not uploaded",
  }[item.status];
}