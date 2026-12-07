const emailOf = (value) => String(value ?? "").trim().toLowerCase();
const active = (row) => row?.is_deactivated !== true && row?.is_active !== false;
const PAGE_SIZE = 100;

async function adminRecipients(directory) {
  const recipients = new Set();
  const seen = new Set();
  for (let offset = 0; offset < 1000; offset += PAGE_SIZE) {
    const rows = await directory.filter({ role: "admin" }, "id", PAGE_SIZE, offset);
    if (!Array.isArray(rows) || rows.length > PAGE_SIZE) throw new Error("Admin directory lookup failed.");
    for (const row of rows) {
      if (!row?.id || row.role !== "admin" || seen.has(row.id)) throw new Error("Admin directory lookup could not be verified.");
      seen.add(row.id);
      const email = emailOf(row.email);
      if (email && active(row)) recipients.add(email);
    }
    if (rows.length < PAGE_SIZE) return [...recipients];
  }
  throw new Error("Admin directory exceeded the notification scan limit.");
}

export async function notifyInventoryPartRequest({ action, result, directory, record }) {
  const request = result?.request;
  const status = { submit: "pending", approve: "approved", reject: "rejected" }[action];
  if (!status || request?.status !== status || !request.id) return;
  const submitted = status === "pending";
  const event = `inventory_request_${submitted ? "submitted" : status}`;
  const name = request.proposed?.name || "Inventory part";
  const recipient = emailOf(request.requested_by_email);
  if (!submitted && !recipient) return;
  const recipients = submitted ? await adminRecipients(directory) : [recipient];
  const payload = {
    action: "record",
    category: "system",
    severity: status === "approved" ? "celebration" : "info",
    title: submitted ? "New inventory part request" : `Inventory request ${status}`,
    body: name,
    deep_link: submitted ? "/MasterInventory?src=requests" : `/EstimatorParts?inventory_request=${encodeURIComponent(request.id)}`,
    source_event: event,
    source_id: request.id,
    dedupe_key: `${event}:${request.id}`,
  };
  let failures = 0;
  for (let i = 0; i < recipients.length; i += 4) {
    const batch = await Promise.allSettled(recipients.slice(i, i + 4).map(async (email) => {
      const result = await record({ ...payload, recipient_email: email });
      if (result?.success !== true || !result.notification?.id) throw new Error("Notification was not verified.");
    }));
    failures += batch.filter((attempt) => attempt.status === "rejected").length;
  }
  if (failures) throw new Error(`${failures} inventory request notifications could not be verified.`);
}
