import { invokeDevin } from '../../shared/devinRelay.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { withEntityRateLimitRetry } from '../../shared/entityRateLimitRetry.ts';
import { requireStaff } from '../../shared/staffAccess.ts';
import { aiSpendingEnabled, AI_DISABLED_MESSAGE } from '../../shared/aiAvailability.ts';

// Runs AI and document reading for the app's own screens. Anyone can open this
// app, and each of these calls spends the workspace's credits, so the screens
// ask here and only staff get an answer.
const TOOLS: Record<string, { run: string; needs: string[]; accepts: string[] }> = {
  ask: { run: 'devin', needs: ['prompt'], accepts: ['prompt', 'response_json_schema', 'file_urls', 'add_context_from_internet', 'model'] },
  read_file: { run: 'ExtractDataFromUploadedFile', needs: ['file_url', 'json_schema'], accepts: ['file_url', 'json_schema'] },
  transcribe: { run: 'TranscribeAudio', needs: ['file_url'], accepts: ['file_url'] },
  draw: { run: 'GenerateImage', needs: ['prompt'], accepts: ['prompt', 'existing_image_urls', 'aspect_ratio'] },
};
const MOST_CHARACTERS = 400_000;

// A stuck screen retrying in a loop could otherwise spend credits in a burst.
// One person gets a generous allowance per window — every real call is a click,
// so normal work never approaches it, while a runaway loop stops itself.
const CALL_WINDOW_MS = 10 * 60 * 1000;
const CALLS_PER_WINDOW = 120;
const callHits = new Map<string, number[]>();
function callAllowed(key: string): boolean {
  const at = Date.now();
  const hits = (callHits.get(key) || []).filter((t) => at - t < CALL_WINDOW_MS);
  if (hits.length >= CALLS_PER_WINDOW) {
    callHits.set(key, hits);
    return false;
  }
  hits.push(at);
  callHits.set(key, hits);
  if (callHits.size > 500) {
    for (const [k, v] of callHits) if (!v.some((t) => at - t < CALL_WINDOW_MS)) callHits.delete(k);
  }
  return true;
}

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = withEntityRateLimitRetry(createClientFromRequest(req));
    const body = await req.json().catch(() => ({}));
    const staff = await requireStaff(base44, body?.session_token);
    const tool = TOOLS[String(body?.tool || '')];
    if (!tool) return Response.json({ error: 'That AI tool is not available.' }, { status: 400 });
    // The owner's master AI switch (estimator AI settings) also stops these
    // tools, so one toggle halts every credit-spending call in the app.
    if (!(await aiSpendingEnabled(base44))) {
      return Response.json({ error: AI_DISABLED_MESSAGE, code: 'ai_disabled' }, { status: 503 });
    }
    if (!callAllowed(String((staff as any)?.email || (staff as any)?.id || 'staff'))) {
      return Response.json({ error: 'That is a lot of AI requests at once. Please wait a few minutes and try again.' }, { status: 429 });
    }
    const params = Object.fromEntries(tool.accepts.filter((name) => body?.params?.[name] !== undefined).map((name) => [name, body.params[name]]));
    if (tool.needs.some((name) => !params[name])) return Response.json({ error: 'There is nothing to work with.' }, { status: 400 });
    if (JSON.stringify(params).length > MOST_CHARACTERS) return Response.json({ error: 'That is too long to send at once.' }, { status: 413 });
    return Response.json({ result: tool.run==='devin'?await invokeDevin('staffAi',params):await base44.asServiceRole.integrations.Core[tool.run](params) });
  } catch (error: any) {
    const status = Number(error?.status ?? error?.response?.status) || 500;
    if (status === 401) return Response.json({ error: error.message }, { status });
    if (status === 402) return Response.json({ error: "This month's credits are used up." }, { status });
    console.error('staffAi failed:', error);
    return Response.json({ error: String(error?.message || 'The AI request failed. Try again.') }, { status: status < 500 ? status : 502 });
  }
}