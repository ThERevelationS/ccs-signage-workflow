import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { waitUntil } from 'base44:runtime';
import { withEntityRateLimitRetry } from '../../shared/entityRateLimitRetry.ts';
import { runMediaAction } from '../../shared/mediaActions.ts';
import { createMediaContext } from '../../shared/mediaContext.ts';
import { authenticateSignShopSession } from '../../shared/signShopSession.ts';

// Photos & Documentation gateway. Every request needs a verified staff session,
// and everything it touches is limited to that person's company.
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = withEntityRateLimitRetry(createClientFromRequest(req), { maxRetries: 2 });
    const body = await req.json().catch(() => ({}));
    const user = await authenticateSignShopSession(base44, body?.session_token);
    const ctx = await createMediaContext(base44, user, {
      sessionToken: body?.session_token,
      browserOrigin: req.headers.get('origin') || '',
      appUrl: req.headers.get('x-base44-app-url') || new URL(req.url).origin,
      defer: (work) => waitUntil(work.catch((error: any) => console.error('media background work failed:', error?.message))),
    });
    return Response.json(await runMediaAction(ctx, body));
  } catch (error: any) {
    const status = Number(error?.status) || 500;
    // Storage refuses new files once the workspace is out of integration
    // credits. That is a wait-and-retry condition, not a broken photo.
    if (status === 402) return Response.json({ error: 'App storage has used up this month\'s credits.', code: 'storage' }, { status: 402 });
    if (status >= 400 && status < 600 && status !== 500) return Response.json({ error: String(error?.message || 'Request refused.'), code: error?.code }, { status });
    console.error('mediaAction failed:', error);
    return Response.json({ error: 'Something went wrong with that photo request. Try again.' }, { status: 500 });
  }
}