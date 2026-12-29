import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { authenticateSignShopSession } from '../../shared/signShopSession.ts';
import { withEntityRateLimitRetry } from '../../shared/entityRateLimitRetry.ts';

Deno.serve(async (req) => {
  try {
    const base44 = withEntityRateLimitRetry(createClientFromRequest(req), { maxRetries: 1 });
    const body = await req.json().catch(() => ({}));
    await authenticateSignShopSession(base44, body?.session_token);

    // Maps JS runs in the browser, so its key is visible in page source by
    // design — it must be a referrer-restricted BROWSER key. The server
    // credential (GOOGLE_MAPS_API_KEY) stays server-side only: it is what
    // findLocalityByAddress and calculateTravelMiles use for Geocoding,
    // Places and Routes, and it is never handed to a browser, admin session
    // or not. Once it left the server it could be called from anywhere and
    // billed to the company's Google project.
    const browserKey = Deno.env.get('GOOGLE_MAPS_BROWSER_KEY');
    if (!browserKey) {
      console.error('getGoogleMapsKey: GOOGLE_MAPS_BROWSER_KEY is not configured');
      return Response.json(
        { error: 'Google Maps is not configured for browser use. An admin must add a referrer-restricted Maps browser key.' },
        { status: 503 },
      );
    }

    return Response.json({ apiKey: browserKey });
  } catch (error) {
    console.error('getGoogleMapsKey error:', error?.message || error);
    const status = Number(error?.status || error?.response?.status || 500);
    // A platform rate limit is transient: hand it back as 429 so the browser
    // backs off instead of retrying a deterministic 500.
    if (status === 429 || /rate limit|too many requests/i.test(String(error?.message || ''))) {
      return Response.json(
        { error: 'Google Maps configuration is busy. Try again shortly.', retry_after_ms: 3000 },
        { status: 429, headers: { 'Retry-After': '3' } },
      );
    }
    const safeStatus = [401, 409, 429, 503].includes(status) ? status : 500;
    return Response.json({ error: safeStatus === 401 ? 'Authentication required' : 'Google Maps configuration could not be loaded safely' }, { status: safeStatus });
  }
});