import { createClientFromRequest } from "npm:@base44/sdk@0.8.53";
import { runInventoryPartRequest } from "../../shared/inventoryPartRequest.mjs";
import { notifyInventoryPartRequest } from "../../shared/inventoryPartRequestNotifications.mjs";
import { authenticateSignShopSession } from "../../shared/signShopSession.ts";

// Deployed artifact revision — bump to force redeploys when shared modules change.
const ARTIFACT_REVISION = "2026-12-21.race-resolution-refined.1";
void ARTIFACT_REVISION;

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return Response.json({ ok: false, error: "Method not allowed." }, { status: 405 });
  const body = await req.json().catch(() => null);
  const base44 = createClientFromRequest(req);
  const user = await authenticateSignShopSession(base44, body?.session_token).catch(() => null);
  if (!user) return Response.json({ ok: false, error: "Authentication required." }, { status: 401 });
  try {
    const service = base44.asServiceRole;
    const result = await runInventoryPartRequest({ entities: service.entities, user, body });
    await notifyInventoryPartRequest({
      action: body?.action, result, directory: service.entities.AuthorizedEmail,
      record: async (payload: Record<string, unknown>) => {
        const response = await service.functions.invoke("notificationAction", { ...payload, session_token: body.session_token });
        return response?.data ?? response;
      },
    }).catch(() => console.warn("Inventory request saved; notification delivery could not be verified.", body?.action));
    return Response.json({ ok: true, ...result });
  } catch (error: any) {
    const conflict = ["OPPORTUNITY_FOUNDATION_CREATE_AMBIGUOUS", "OPPORTUNITY_FOUNDATION_FIELD_CONFLICT"].includes(error?.code);
    const status = conflict ? 409 : [400, 401, 403, 404, 409].includes(error?.status) ? error.status : 500;
    const message = status === 500 ? "The inventory request could not be verified. Reload before retrying." : error.message;
    return Response.json({ ok: false, error: message }, { status });
  }
});
