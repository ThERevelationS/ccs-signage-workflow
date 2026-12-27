import { createClientFromRequest } from "npm:@base44/sdk@0.8.52";
import { authenticateSignShopSession } from "../../shared/signShopSession.ts";
import { officeAction } from "../../shared/permitOfficeEvents.mjs";

Deno.serve(async (req) => {
  if (req.method !== "POST") return Response.json({error:"POST required"}, {status:405});
  try {
    const client = createClientFromRequest(req);
    const body = await req.json().catch(() => null);
    const user = await authenticateSignShopSession(client, body?.session_token);
    const result = await officeAction(client.asServiceRole.entities, user, body);
    return Response.json(result, {headers:{"Cache-Control":"no-store"}});
  } catch (err) {
    const code = (err as {status?:number})?.status;
    const status = code && [400,401,403,404,409,429].includes(code) ? code : 500;
    return Response.json({error:status === 400 ? "Check the office details." : status === 409 ? "This report changed. Refresh and try again." : "Office directory unavailable."}, {status});
  }
});