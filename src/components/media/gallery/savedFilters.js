// Saved filters are kept the way they appear in the page address. "Last 7 days"
// is kept as those words, so it still means the last 7 days next month.
import { datePresets } from "./galleryModel";

const KEYS = ["q", "from", "to", "kind", "people", "stages", "tags", "evidence", "annotated", "view", "show"];

export function addressToSave(params) {
  const kept = new URLSearchParams([...params].filter(([key, value]) => KEYS.includes(key) && value));
  if (![...kept.keys()].some((key) => key !== "view")) return "";
  const preset = datePresets().find(({ from, to }) => from === kept.get("from") && to === kept.get("to"));
  if (preset) {
    kept.delete("from");
    kept.delete("to");
    kept.set("range", preset.label);
  }
  return kept.toString();
}

export function savedAddress(address) {
  const kept = new URLSearchParams(address);
  const preset = datePresets().find(({ label }) => label === kept.get("range"));
  kept.delete("range");
  if (preset) {
    kept.set("from", preset.from);
    kept.set("to", preset.to);
  }
  return kept;
}

// Puts saved filters in place of the current ones, and leaves the job alone.
export function applyAddress(params, saved) {
  const next = new URLSearchParams([...params].filter(([key]) => ![...KEYS, "deleted", "photo"].includes(key)));
  for (const [key, value] of saved) next.append(key, value);
  return next;
}