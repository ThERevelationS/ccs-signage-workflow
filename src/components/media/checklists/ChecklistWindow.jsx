import { Suspense } from "react";
import { lazyPage } from "@/lib/lazyPage";
import { closeChecklist, useOpenChecklist } from "./openChecklist";

const ChecklistPanel = lazyPage(() => import("./ChecklistPanel"));

// Sits with the page frame and stays empty until a screen opens a checklist.
export default function ChecklistWindow() {
  const open = useOpenChecklist();
  if (!open) return null;
  return <Suspense fallback={null}><ChecklistPanel key={open.at} id={open.id} notice={open.notice} onClose={closeChecklist} /></Suspense>;
}