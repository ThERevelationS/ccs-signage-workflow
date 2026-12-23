import { Suspense } from "react";
import { lazyPage } from "@/lib/lazyPage";
import { closeTask, useTaskWindow } from "./taskWindow";

const TaskPanel = lazyPage(() => import("./TaskPanel"));

// Sits with the page frame and stays empty until a screen opens a task.
export default function TaskWindow() {
  const open = useTaskWindow();
  if (!open) return null;
  return <Suspense fallback={null}><TaskPanel key={open.at} task={open.task} notice={open.notice} onChange={open.onChange} onClose={closeTask} /></Suspense>;
}