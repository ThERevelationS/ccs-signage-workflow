import assert from "node:assert/strict";
import { test } from "node:test";
import { notifyInventoryPartRequest } from "../base44/shared/inventoryPartRequestNotifications.mjs";

const request = { id: "request-1", requested_by_email: "Staff@Example.test", proposed: { name: "Bracket" } };
const directory = {
  filter: async (query) => {
    assert.deepEqual(query, { role: "admin" });
    return [
      { id: "1", role: "admin", email: "Admin@example.test" },
      { id: "2", role: "admin", email: "admin@example.test" },
      { id: "3", role: "admin", email: "inactive@example.test", is_active: false },
      { id: "4", role: "admin", email: "disabled@example.test", is_deactivated: true },
    ];
  },
};

test("submission targets active distinct admins and uses the same record key on retry", async () => {
  const calls = [];
  const record = async (payload) => {
    calls.push(payload);
    return { success: true, notification: { id: "notice" } };
  };
  const args = { action: "submit", result: { request: { ...request, status: "pending" } }, directory, record };
  await notifyInventoryPartRequest(args);
  await notifyInventoryPartRequest({ ...args, result: { ...args.result, reused: true } });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], calls[1]);
  assert.equal(calls[0].recipient_email, "admin@example.test");
  assert.equal(calls[0].deep_link, "/MasterInventory?src=requests");
  assert.equal(calls[0].dedupe_key, "inventory_request_submitted:request-1");
});

test("only verified approval and rejection target the stored requester with a scoped link", async () => {
  const calls = [];
  const record = async (payload) => {
    calls.push(payload);
    return { success: true, notification: { id: "notice" } };
  };
  for (const [action, status] of [["approve", "approved"], ["reject", "rejected"], ["withdraw", "withdrawn"],
    ["review", "pending"], ["submit", "approved"], ["approve", "pending"]]) {
    await notifyInventoryPartRequest({ action, result: { request: { ...request, status } }, record });
  }
  assert.deepEqual(calls.map((p) => p.dedupe_key), ["inventory_request_approved:request-1", "inventory_request_rejected:request-1"]);
  assert.ok(calls.every((p) => p.recipient_email === "staff@example.test" && p.deep_link === "/EstimatorParts?inventory_request=request-1"));
});

test("a failed recipient does not prevent attempts for other admins", async () => {
  const calls = [];
  await assert.rejects(notifyInventoryPartRequest({
    action: "submit", result: { request: { ...request, status: "pending" } },
    directory: { filter: async () => ["first", "second"].map((id) => ({ id, role: "admin", email: `${id}@example.test` })) },
    record: async ({ recipient_email }) => {
      calls.push(recipient_email);
      if (recipient_email.startsWith("first")) throw new Error("Unavailable");
      return { success: true, notification: { id: "notice" } };
    },
  }), /1 inventory request notification/);
  assert.deepEqual(calls, ["first@example.test", "second@example.test"]);
});
