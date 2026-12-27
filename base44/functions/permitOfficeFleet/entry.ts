import { createClientFromRequest } from "npm:@base44/sdk@0.8.52";
import { authenticateSignShopSession } from "../../shared/signShopSession.ts";
import { fleetAction } from "../../shared/permitOfficeFleet.mjs";

// Fleet-only counterpart of permitOfficeAction: the office-intake worker
// claims employee-submitted leads and writes research outcomes back onto the
// same append-only event. Admin session required — ordinary staff use
// permitOfficeAction, never this endpoint.
Deno.serve(async (req) => {
  if (req.method !== "POST") return Response.json({error:"POST required"}, {status:405});
  try {
    const client = createClientFromRequest(req);
    const body = await req.json().catch(() => null);
    const user = await authenticateSignShopSession(client, body?.session_token);
    const result = await fleetAction(client.asServiceRole.entities, user, body);
    return Response.json(result, {headers:{"Cache-Control":"no-store"}});
  } catch (err) {
    const code = (err as {status?:number})?.status;
    const status = code && [400,401,403,404,409,429].includes(code) ? code : 500;
    return Response.json({error:status === 409 ? "Lead changed — reload and retry." : "Fleet handoff unavailable."}, {status});
  }
});
