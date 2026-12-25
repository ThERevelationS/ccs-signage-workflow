// Template copied by migration.mjs to base44/shared/devinRelay.ts.
import { secrets } from 'base44:runtime';

export async function invokeDevin(feature: string, input: any): Promise<any> {
  if (secrets.get('CCS_DEVIN_ENABLED') !== '1') throw new Error('Devin relay is disabled.');
  const rawUrl = String(secrets.get('CCS_DEVIN_URL') || '');
  const secret = String(secrets.get('CCS_DEVIN_SECRET') || '');
  let endpoint: URL;
  try {
    endpoint = new URL(rawUrl);
  } catch {
    throw new Error('Devin relay is not configured.');
  }
  const configured = rawUrl.replace(/\/$/, '');
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || configured !== endpoint.origin) {
    throw new Error('Devin relay is not configured.');
  }
  if (secret.length < 32) throw new Error('Devin relay is not configured.');
  let response: Response;
  try {
    response = await fetch(`${endpoint.origin}/v1/ask`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` },
      body: JSON.stringify({
        feature,
        prompt: input?.prompt,
        schema: input?.response_json_schema,
        web: input?.add_context_from_internet === true,
        files: input?.file_urls ?? [],
        jurisdiction: input?.jurisdiction,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(45_000),
    });
  } catch {
    throw new Error('Devin relay request failed.');
  }
  if (!response.ok) throw new Error('Devin relay request failed.');
  try {
    const body = await response.json();
    return body?.result;
  } catch {
    throw new Error('Devin relay returned an invalid response.');
  }
}
