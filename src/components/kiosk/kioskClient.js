// Kiosk mode client contract.
//
// A kiosk device holds ONE revocable access key in localStorage. The key is
// exchanged for a server-validated policy on every load; the server decides
// which pages and operations that device may use. Nothing here grants access
// on its own — the UI only mirrors what the backend already allows.

export const KIOSK_KEY_STORAGE = "ccs_kiosk_access_key";

// Pages a kiosk device can be allowed to view. Kept in step with
// base44/shared/kioskAccess.ts — the backend refuses anything not listed there.
export const KIOSK_PAGES = [
  { value: "TimeClock", label: "Time Clock", hint: "Clock in / clock out, face and badge identification" },
  { value: "MyWorkflow", label: "My Workflow", hint: "Personal task board and assigned jobs" },
  { value: "MainWorkflow", label: "Main Workflow", hint: "Shop-wide job board" },
  { value: "SalesPipeline", label: "Sales Pipeline", hint: "Open opportunities and follow-ups" },
  { value: "Opportunities", label: "Opportunities", hint: "Opportunity records and activity" },
  { value: "Estimating", label: "Estimating", hint: "Estimates in progress" },
  { value: "Permitting", label: "Permitting", hint: "Permit queue and jurisdiction status" },
  { value: "Design", label: "Design", hint: "Design queue" },
  { value: "Production", label: "Production", hint: "Production schedule" },
  { value: "Fabrication", label: "Fabrication", hint: "Fabrication queue" },
  { value: "InstallationDeliver", label: "Installation / Delivery", hint: "Install and delivery schedule" },
  { value: "OrderForm", label: "Order Form", hint: "Material and supply orders" },
  { value: "Inventory", label: "Inventory", hint: "Stock levels and items" },
];

export const KIOSK_OPERATIONS = [
  { value: "timeclock.use", label: "Use the time clock", hint: "Clock in, clock out, breaks" },
  { value: "task.create", label: "Create tasks", hint: "Add new office tasks" },
  { value: "task.edit", label: "Edit tasks", hint: "Change task text, owner or due date" },
  { value: "task.complete", label: "Complete tasks", hint: "Mark tasks and sub-tasks done" },
];

export const DEFAULT_KIOSK_PAGES = ["TimeClock", "MyWorkflow"];
export const DEFAULT_KIOSK_OPERATIONS = ["timeclock.use", "task.create", "task.edit", "task.complete"];

export const kioskPageLabel = (value) => KIOSK_PAGES.find((p) => p.value === value)?.label || value;

// Synchronous flag for code that runs outside the kiosk provider (login gates,
// navigation). Only ever set from a server-validated policy.
let kioskActive = false;
export const kioskIsActive = () => kioskActive;
export const setKioskActive = (value) => { kioskActive = !!value; };

export function readKioskKey() {
  try {
    return String(localStorage.getItem(KIOSK_KEY_STORAGE) || "").trim();
  } catch {
    return "";
  }
}

export function writeKioskKey(key) {
  try {
    localStorage.setItem(KIOSK_KEY_STORAGE, String(key || "").trim());
  } catch {}
}

export function clearKioskKey() {
  try {
    localStorage.removeItem(KIOSK_KEY_STORAGE);
  } catch {}
}

// Route → kiosk page key. The app's root route renders My Workflow.
export function kioskPageForPath(pathname) {
  const clean = String(pathname || "/").split("?")[0].replace(/\/+$/, "");
  if (!clean || clean === "/") return "MyWorkflow";
  return clean.split("/").filter(Boolean)[0] || "MyWorkflow";
}