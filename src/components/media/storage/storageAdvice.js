// What is wrong with storage right now and what to do about it. Each line comes
// from a recorded state; nothing is predicted.
const many = (count, word) => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;
const names = (rows) => rows.slice(0, 3).map((row) => row.file_name).join(", ") + (rows.length > 3 ? ` and ${rows.length - 3} more` : "");

export function storageAdvice(health, uploads = []) {
  const problems = [];
  const having = (status) => uploads.filter((item) => item.status === status);
  const [blocked, offline, failed] = ["storage", "offline", "failed"].map(having);
  if (blocked.length) problems.push({ title: `${many(blocked.length, "upload")} on this device can't be stored`, text: `${blocked[0].error} They stay on this device and keep trying. Sending new photos to Google Drive gets around it.`, act: "retry", settings: true });
  if (offline.length) problems.push({ title: `${many(offline.length, "upload")} on this device waiting for a connection`, text: "They upload by themselves once the device is back online. Keep the app open." });
  if (failed.length) problems.push({ title: `${many(failed.length, "upload")} on this device failed`, text: failed[0].error, act: failed.some((item) => !item.refused) ? "retry" : undefined });
  if (health.unfinished.length) problems.push({ title: `${many(health.unfinished.length, "upload")} started over an hour ago and never finished`, text: `${names(health.unfinished)}. Ask ${[...new Set(health.unfinished.map((row) => row.uploaded_by_name).filter(Boolean))].join(", ") || "whoever added them"} to open the app on the same device so they can finish.` });
  for (const place of health.providers) {
    if (place.in_use && !place.connected) {
      const text = place.key === "shop_server" ? "Turn on the shop computer that runs the file agent and check that it has a shared folder. Waiting copies carry on by themselves." : "Connect it again, or send new photos somewhere else.";
      problems.push({ title: `${place.label} is not available`, text, settings: true });
    }
    if (place.limit_bytes && place.used_bytes / place.limit_bytes > 0.9) problems.push({ title: `${place.label} is almost full`, text: "Free up space or add more in that account. New photos fail once it is full.", settings: true });
  }
  if (health.copies.failed) problems.push({ title: `${health.copies.failed.toLocaleString()} second ${health.copies.failed === 1 ? "copy" : "copies"} failed`, text: `The originals are safe. Last reason: ${health.copies.problems[0]?.last_error || "not recorded"}`, settings: true });
  return problems;
}