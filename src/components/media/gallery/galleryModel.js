// Gallery rules that don't touch the screen: filters in the page address, date
// grouping, labels, and what a selection click means.
import { format, isValid, parseISO, subDays } from "date-fns";

export const STAGES = [
  { value: "sales", label: "Sales" },
  { value: "estimating", label: "Estimating" },
  { value: "permitting", label: "Permitting" },
  { value: "design", label: "Design" },
  { value: "production", label: "Production" },
  { value: "fabrication", label: "Fabrication" },
  { value: "installation", label: "Installation" },
  { value: "completed", label: "Completed" },
];

export const KINDS = [
  { value: "photo", label: "Photos" },
  { value: "video", label: "Videos" },
];

// How a photo is used on tasks and checklists.
export const EVIDENCE = [
  { value: "before", label: "Before the work" },
  { value: "done", label: "Finished work" },
  { value: "reference", label: "For reference" },
  { value: "checklist", label: "On a checklist" },
  { value: "none", label: "Not used as evidence" },
];

const LISTS = ["people", "stages", "tags", "evidence"];
const TEXTS = ["q", "from", "to", "kind"];
const FLAGS = ["annotated", "deleted"];

export function readFilters(params) {
  const filters = {};
  for (const key of TEXTS) if (params.get(key)) filters[key] = params.get(key);
  for (const key of LISTS) if (params.getAll(key).length) filters[key] = params.getAll(key);
  for (const key of FLAGS) if (params.get(key) === "1") filters[key] = true;
  return filters;
}

export function writeFilters(params, filters) {
  const next = new URLSearchParams(params);
  for (const key of [...TEXTS, ...LISTS, ...FLAGS]) next.delete(key);
  for (const key of TEXTS) if (filters[key]) next.set(key, filters[key]);
  for (const key of LISTS) for (const value of filters[key] || []) next.append(key, value);
  for (const key of FLAGS) if (filters[key]) next.set(key, "1");
  return next;
}

export const hasFilters = (filters) => Object.keys(filters).some((key) => key !== "deleted");

export function datePresets(today = new Date()) {
  const day = (date) => format(date, "yyyy-MM-dd");
  return [
    { label: "Today", from: day(today), to: day(today) },
    { label: "Yesterday", from: day(subDays(today, 1)), to: day(subDays(today, 1)) },
    { label: "Last 7 days", from: day(subDays(today, 6)), to: day(today) },
    { label: "Last 30 days", from: day(subDays(today, 29)), to: day(today) },
    { label: "This year", from: `${today.getFullYear()}-01-01`, to: day(today) },
  ];
}

const shortDay = (value) => format(parseISO(value), "MMM d, yyyy");

export function dateLabel({ from, to }) {
  if (!from && !to) return "";
  const preset = datePresets().find((item) => item.from === from && item.to === to);
  if (preset) return preset.label;
  if (from && from === to) return shortDay(from);
  if (from && to) return `${shortDay(from)} to ${shortDay(to)}`;
  return from ? `Since ${shortDay(from)}` : `Until ${shortDay(to)}`;
}

export function dayTitle(day) {
  const date = parseISO(day || "");
  return isValid(date) ? format(date, "EEEE, MMMM d, yyyy") : "Date unknown";
}

export function clockTime(asset) {
  if (!asset.captured_time) return "";
  const date = parseISO(`2000-01-01T${asset.captured_time}`);
  return isValid(date) ? format(date, "h:mm a") : "";
}

export function initials(name) {
  const words = String(name || "").split(/[\s@._-]+/).filter(Boolean);
  return ((words[0]?.[0] || "") + (words[1]?.[0] || "")).toUpperCase() || "?";
}

export function fileSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function clipLength(seconds) {
  const total = Math.round(seconds || 0);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function groupByDay(items) {
  const days = new Map();
  for (const item of items) {
    const day = item.captured_day || "";
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(item);
  }
  return [...days].map(([day, photos]) => ({ day, photos }));
}

export function uniqueById(items) {
  const seen = new Set();
  return items.filter((item) => !seen.has(item.id) && seen.add(item.id));
}

// Shift extends from the last photo touched; otherwise a click flips one photo.
export function nextSelection(selected, order, id, { range, anchor }) {
  const next = new Set(selected);
  const from = order.indexOf(anchor);
  const to = order.indexOf(id);
  if (range && from >= 0 && to >= 0) {
    for (let i = Math.min(from, to); i <= Math.max(from, to); i += 1) next.add(order[i]);
    return next;
  }
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

// A photo that just finished uploading can go straight into a gallery with no
// filters. Filtered galleries are re-read instead of guessing whether it fits.
export function insertPhoto(pages, asset, oldestFirst) {
  if (!pages?.length || pages.some((page) => page.items.some((item) => item.id === asset.id))) return pages;
  const before = (a, b) => (oldestFirst ? a.captured_at < b.captured_at : a.captured_at > b.captured_at);
  for (let index = 0; index < pages.length; index += 1) {
    const page = pages[index];
    const spot = page.items.findIndex((item) => before(asset, item));
    const last = index === pages.length - 1 && !page.has_more;
    if (spot < 0 && !last) continue;
    const items = [...page.items];
    items.splice(spot < 0 ? items.length : spot, 0, asset);
    return pages.map((entry, position) => ({
      ...entry,
      ...(position === index ? { items } : {}),
      ...(position === 0 && typeof entry.total === "number" ? { total: entry.total + 1 } : {}),
    }));
  }
  return pages;
}